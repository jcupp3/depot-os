# Depot OS for Card Depot 412: pitch brief

**The short version.** Card Depot 412 makes its money on grading, selling slabs to regular buyers, supply contracts and Whatnot shows. The software card shops buy today mostly covers the register, a website and marketplace listing. Depot OS puts all four of those jobs on one stock ledger, with Whatnot as the hub. It's also built so staff can run it through an AI assistant (Muse, Dot or Duet), with a staff tap before anything moves money, moves stock or contacts a customer. Payments run on North.

## 1. What shops pay for today (prices as each vendor's page showed on Nov 24, 2026)

| Tool | What it covers | Published price |
|---|---|---|
| BinderPOS (TCGplayer) | POS, inventory, site, buylist, events, eBay and TCGplayer sync; needs Shopify | $100 to $150 a month, plus Shopify |
| SortSwift | Inventory, scanning, auto-pricing, POS, buylist, sync to 10 marketplaces | Free up to $499 a month |
| Storepass | Buylist, POS, price automation, storefront | $99 a month plus 2% of sales, up to $4,999 a month |
| TCGplayer Pro | Site, in-store POS, kiosk | No monthly fee; 2.5% on shipped online sales |
| Mascot | Listing to eBay, Whatnot, TikTok; reports; Card Hunter slab search | $990 to $3,990 a year, plus about 1% of marketplace sales |
| Card Dealer Pro | AI scanning and listing to eBay, Whatnot, Shopify | $9 to $59 a month |
| Grade Flow Tracker | PSA submission tracking inside Shopify | $14.99 a month |

Whatnot charges 8% commission on TCG and sports singles (0% on the part over $1,500, for a limited time), plus 2.9% + $0.30 processing. It now has a Seller API covering products, stock, show lineups, orders, shipping and show analytics, plus a Shopify sync. PSA raised prices in February 2026: Value Bulk is $24.99, Value $32.99, Regular $79.99 at about 25 business days.

## 2. What to build, ranked by value to this shop

| Rank | Feature | Gap in off-the-shelf tools |
|---|---|---|
| 1 | **Whatnot as the hub:** one count across counter, site and both Whatnot accounts; show run sheet with cost and floor price; after-show reconciliation to true profit | Tools list items to Whatnot, and the Shopify app syncs stock. None of the pages reviewed showed a run sheet or a settle-to-cost report |
| 2 | **Grading pipeline:** each card from submit to slab, with grader, tier, fee, ship date, grade expected vs returned, and cost and margin per slab. The slab drops into stock at full cost | Grade Flow Tracker tracks PSA status only. Double Holo does grading ROI for Pokémon only, with no tie to inventory |
| 3 | **Slab buyer list:** each buyer's wants (card, grade, price range). When a matching slab comes back or comes in, buyers get a first look before Whatnot or the site | Mascot's Card Hunter finds slabs on other marketplaces. Shopify wishlist apps send back-in-stock alerts by product, not by card, grade and price |
| 4 | **Supply contracts and allocations:** what's inbound, allocation per release, contract terms, landed cost per box including shipping. It all feeds the ledger | Not seen in any of the tools reviewed |
| 5 | **Assistant-first back office** (section 3) | Whatnot offers its own MCP server. None of the store tools reviewed showed one |
| 6 | **Trade-ins that feed shows:** cards bought at the counter go onto the next show at known cost | Buylists are common (SortSwift, BinderPOS, Storepass). The link to shows is not |
| 7 | **Live at Depot website:** show schedule, lineups, replays, pickup for local Whatnot buyers, buyer-to-regular perk | Not seen in the pages reviewed |
| 8 | Pricing, scanning and a POS on North | Common; needed, but not the selling point |

## 3. Built for assistants

- **Named, safe actions** an assistant can call, each with clear inputs and outputs: receive stock, price a trade-in, prep a show, reconcile a show, submit for grading, check in a graded return, list a slab, notify slab buyers, log an inbound allocation. The layer is MCP-style.
- **A daily "what needs doing" list** the assistant reads and works through. The back office Today screen already builds one.
- **Approval taps:** anything that moves money, moves stock or contacts a customer waits for a staff tap. Every change is logged with who did what and when.
- **Plain-language summaries** an assistant can read out loud, for example: "Two slabs came back from PSA, one 10. Three buyers want it."

## 4. Ask Depot: the assistant knows every card and box

Staff, or their assistant, ask in plain words and get an answer drawn from the ledger:
- "What's in stock?" gives the counts by item, including how many are held for a show or a pickup.
- "What did we pay?" gives the true cost of each batch, including grading and shipping on slabs.
- "How much is this?" gives the asking price and the member price.
- "What should I offer / sell it for?" gives a suggested buy and sell price from market price, condition or grade, and the shop's own margin rules.
- "What has it sold for?" gives recent comps, and the shop's own past sales of that card.

Every answer says where its price came from and how fresh it is, for example "TCGplayer market via TCGdex, 3 hours ago" or "your last sale, Nov 12". Answers come from the ledger only, so the assistant never guesses at stock.

## 5. Free data and tools to plug in (checked Nov 24, 2026)

| Source | What it gives | Terms that matter |
|---|---|---|
| Scryfall (Magic) | Card data, images, daily prices; no key | Free for building Magic tools; the data can't be put behind a paywall. About 10 requests a second; cache 24 hours. **Unclear** whether a store's own system fits; ask Scryfall |
| TCGdex (Pokémon) | Card and set data in 10+ languages; market price integration | Free and open source per its site. License and price terms **not read**; check its GitHub before launch |
| YGOPRODeck (Yu-Gi-Oh!) | Cards, sets, images, prices from TCGplayer, Cardmarket, eBay and others | Free. 20 requests a second. Store the data and re-host images, no hotlinking |
| PSA Public API | Cert check by cert number | Free account, 100 calls a day. Paid plans for more. End-user agreement **not read** |
| Whatnot Seller API | Products, stock, show lineups, orders, shipping, show analytics, webhooks | Owner creates the access token. Whether every seller gets access is **not stated** |
| eBay Browse API | Live fixed-price listings | 5,000 calls a day by default. Production access is for eBay partners only and needs an approval. **Uncertain** |
| Instagram (Meta) Content Publishing API | Post photos, reels and stories to a business account | Free with a business account; there's a daily post cap (**check Meta's page** for the number) |
| TikTok Content Posting API | Post videos | Free, but an app has to pass TikTok's audit before posts can be public (**check**) |
| Release calendars | Topps release calendar, Pokémon press site, ICv2 product calendars | Official pages to read, not data feeds. Wizards and One Piece official sites **not checked** |

**Not free, so left out:** the pokemontcg.io API (shut to new sign-ups; it points to Scrydex, which is paid), SportsCardsPro sports prices (paid plan), and graded sports comps. For sports cards and graded prices, Depot OS keeps the one-tap eBay sold and PSA searches, and staff save what they see.

**Open-source code worth a look:**
- Yet Another Magic Card Recognizer: webcam card recognition. Apache-2.0, reusable with notice.
- cardexx: a Pokémon scanner using YOLOv8 and image matching. Unlicense, but its card images came from the closed pokemontcg.io.
- jslok card-scanner: Pokémon image hashing. No license shown, so ideas only, no code.

CGC and Beckett cert lookups couldn't be read here; check them by hand.

## 6. Beyond inventory

- **Drop radar (free):** a calendar of release dates and restocks for Pokémon, sports, Magic and One Piece, built from the official calendars above. Each release links to preorder holds, the allocation it's owed, and a show slot.
- **Market pulse (free):** a short daily digest of news and price movers, only for cards and boxes the shop actually stocks. The assistant reads it out at opening.
- **Social helper (free APIs, staff approve every post):** new stock, slabs back from grading and show nights become draft posts for Instagram, TikTok and Facebook, with the item's photo from the ledger. Includes a weekly post plan and a simple growth report: followers, posts and the sales that followed.
- **Deal finder (free to build, eBay access uncertain):** watches for cards that fit the shop's supply contracts and its slab buyers' wants. Each target has a price ceiling set from market price and the shop's margin. Matches land on a ranked buy list with the expected margin, and staff get an alert. Nothing is bought automatically; staff decide. It uses official APIs only, no scraping. eBay's Browse API allows 5,000 calls a day by default, but production use is "intended for eBay partners only" and needs an approval eBay doesn't guarantee. Search results must be fixed-price listings only. Until that approval comes through, it runs on sample listings. eBay sold prices weren't found on the pages checked.
- **Nobody else has this, 1: the after-show recap.** Once a show is reconciled, the assistant drafts a recap post with the big hits, thank-yous to top buyers, and the date of the next show. It also drafts follow-ups to buyers who bid but lost, offering matching stock. Staff approve each one.
- **Nobody else has this, 2: slab return to sold.** When a slab comes back from PSA, Depot OS logs its true cost, alerts the buyers whose wants match, drafts the social post, and sets it on the next show's run sheet if nobody claims it. One tap at each step.

## 7. What Depot OS does now, honestly

**Built and tested (75 tests), working in the demo:**
- Stock by batch with real cost and profit, holds, returns.
- Whatnot show holds, release and settle for both accounts.
- The shop website with pickup checkout, singles with grade and market price, and a worth-grading list.
- Trade-in buying and website trade-in requests.
- Customers, the lounge and store credit.
- Barcode and cert scanning, and an activity log.

**Demo only, not live yet:**
- North is test mode only; no card is charged. The real connection is Jeff's build.
- Whatnot isn't connected; show results are typed in from the payout.
- Data lives in the browser, with no logins or hosting.
- Prices are samples.
- No grading pipeline, slab buyer list, contracts or assistant actions yet.

## 8. Build order

1. **Go live, core:** hosting, database, staff logins, import their stock, North at the counter and online.
2. **Assistant layer and Ask Depot:** named actions, approval taps, the change log, the daily list, and price and stock answers with sources.
3. **Whatnot hub:** push lineups and stock, pull orders, auto-reconcile, the after-show recap and Live at Depot. Needs Whatnot Seller API access.
4. **Grading pipeline, slab buyers and deal finder:** PSA cert check, first-look alerts, slab return to sold, and the ranked buy list for contracts and buyer wants.
5. **Supply, drops and socials:** contracts and landed cost, the drop radar tied to allocations and preorders, the social helper, market pulse, and owner reports.

## 9. Talking points for the meeting

1. "Every slab shows what it really cost you: card, grading fee, shipping. You know your margin before it sells."
2. "When a slab comes back, the buyers who want it get first look, before it hits Whatnot."
3. "One count for the counter, the site and both Whatnot accounts. Every show gets a run sheet before and a profit report after."
4. "Your staff can ask their assistant 'what's this worth, what did we pay, how many are left' and get the answer from your own stock, with where the price came from."
5. "Payments run on North, with a free North POS for the counter, and every sale carries the Depot order number."

## Sources
- BinderPOS: https://seller.tcgplayer.com/blog/articles/unlocking-the-power-of-binderpos-understanding-the-fee-structure
- SortSwift: https://sortswift.com/pricing
- Storepass: https://storepass.co/
- TCGplayer Pro: https://help.tcgplayer.com/hc/en-us/articles/115003242688-TCGplayer-Pro-Pricing
- Mascot plans: https://intercom.help/withmascot/en/articles/15606327-mascot-subscription-plans
- Mascot Card Hunter: https://www.withmascot.com/features/card-hunter
- Card Dealer Pro: https://www.carddealerpro.com/
- Grade Flow Tracker: https://apps.shopify.com/grading-submission-tracker
- Double Holo grading ROI: https://help.doubleholo.com/en/articles/10308929
- PSA prices: https://www.psacard.com/info/submission-updates
- Whatnot fees: https://help.whatnot.com/hc/en-us/articles/4847069165965-Whatnot-s-Selling-and-Processing-Fees
- Whatnot Seller API: https://developers.whatnot.com/docs
- Shopify x Whatnot: https://help.whatnot.com/hc/en-us/articles/44650692889997-Shopify-x-Whatnot-Integration

- Scryfall: https://scryfall.com/docs/api
- TCGdex: https://tcgdex.dev/
- YGOPRODeck: https://ygoprodeck.com/api-guide/
- pokemontcg.io notice: https://docs.pokemontcg.io/
- PSA Public API: https://www.psacard.com/publicapi/documentation
- eBay Browse API: https://developer.ebay.com/api-docs/buy/browse/static/overview.html, https://www.developer.ebay.com/api-docs/buy/buy-requirements.html and https://developer.ebay.com/develop/get-started/api-call-limits
- SportsCardsPro API: https://sportscardspro.com/api-documentation
- Whatnot API tokens: https://developers.whatnot.com/docs/getting-started/authentication
- Instagram publishing: https://developers.facebook.com/docs/instagram-platform/content-publishing/
- TikTok posting: https://developers.tiktok.com/doc/content-posting-api-get-started
- Topps calendar: https://www.topps.com/release-calendar
- ICv2 Pokémon 2026 calendar: https://icv2.com/articles/news/view/61079/pokemon-tcg-2026-product-calendar
- Yet Another Magic Card Recognizer: https://github.com/ForOhForError/Yet-Another-Magic-Card-Recognizer
- cardexx: https://github.com/LMilazzo/cardexx
- card-scanner: https://github.com/jslok/card-scanner

Not checked: CrystalCommerce has no public price, and the Whatnot API pages don't say who gets access. A "not seen" gap means it wasn't on the pages reviewed, not that no tool anywhere does it.
