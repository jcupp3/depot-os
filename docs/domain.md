# Depot OS domain

The words we use, what each one means in the shop, and where it lives in the code. Types are in `src/ledger/types.ts`; the whole shop is one `LedgerState`. Money is always integer cents.

## Glossary

| Word | Means | In the code |
| --- | --- | --- |
| **Item** | Anything the shop sells: a sealed box or pack, a raw single, a slab, a supply. One row per thing on the price list, not per copy | `Product` (`kind`: `sealed`, `raw`, `graded`) in `products` |
| **Lot** | A batch of the same item that came in together at one cost. Stock is counted per lot so cost per unit stays right (oldest lot sells first) | `Batch` in `batches`, its counts in `stock` (`BatchStock`) |
| **Buy lot** | A collection or bulk bought over the counter, with its cost split across what came in | `BuyLot` in `buyLots` |
| **Single** | One raw card, with game, set, number and condition (NM, LP, MP, HP, DMG) | `Product` with `kind: 'raw'` and `card: CardInfo` |
| **Slab** | A graded card in a sealed case, with grader (PSA, BGS, CGC, SGC), grade and cert number | `Product` with `kind: 'graded'` |
| **Comps** | Recent market sales used to price singles and slabs | `Comps` in `comps` |
| **Sale** | An order: lines, channel (counter, web, Whatnot), payments, fulfillment (in store, pickup, ship) | `Order` in `orders` (lines take units from lots as `Allocation`), money in `Payment` (card or cash) and `Tender` (gift card, credit, layaway) |
| **Return** | Items coming back from a sale, with seal check and refund or credit | `Return` in `returns` |
| **Trade-in** | A customer's offer to sell cards to the shop, typed or uploaded as a spreadsheet before they come in | `TradeRequest` in `trades` |
| **Customer** | A person the shop knows: contact, consent to texts or email, credit, points, want list | `Customer` in `customers`, `Want` in `wants` |
| **Member** | A customer on a Lounge plan, billed monthly or yearly on North, with perks and renewals | `MembershipProgram`, `MemberPlan` in `membership` |
| **Event** | A tournament, prerelease or league night: seats, check-in, pairings, rounds, prizes as store credit | `StoreEvent` (with `EventEntry`, `Pairing`, `EventRound`) |
| **Show** | A Whatnot live stream. Stock is held for it so it can't be sold elsewhere; after the show, sales are recorded and leftovers released | `Show` in `shows`; held units in `Show.reservations` and the lot's reserved count |
| **Payout** | Money the shop owes out: a consignor's share of a consigned sale, store credit issued for a trade-in, or a cash buy | `ConsignmentBook` (`consignment`), trade and buy-lot payments |
| **Gift card** | Money the shop holds for whoever has the card | `GiftCard` in `giftCards` |
| **Layaway** | An item held while a customer pays over time | `Layaway` in `layaways` |
| **Grading submission** | Cards sent to a grader, tracked until they come back as slabs at full cost | `Submission` in `grading` |
| **Slab buyer** | A regular who wants a certain card at a certain grade and price; gets first look when one comes in | `SlabWant`, `FirstLook` in `slabBuyers` |
| **Drop** | A new release or restock: calendar, incoming shipments, restock reports, want-list alerts | `DropDeskState` |
| **Day close** | End of day: expected vs counted cash, card total matched to North's batch | `DayClose` in the staff book |
| **Proposal** | Something an assistant wants to do that waits for a staff tap (anything that moves money or stock or contacts a customer) | `Proposal` in `assist` |
| **Log** | One line for every change: what, who, when | `LogEntry` in `log`; assistant calls in `AuditEntry` |

## How the pieces connect

```
Supplier ──receive──> Lot ──> Item <──price── Comps
                       │        │
            hold for   │        ├──> Sale (counter / web / Whatnot) ──> Payment (North)
            a Show  ───┘        │         └──> Return
                                │
Customer ──trade-in──> Buy lot ─┘      Customer ──> Member (Lounge, billed on North)
    │                                      │
    └──> Want list / Slab want ──alerts──> Customer (only if they opted in, staff approve)

Event ──seats──> Sale;  prizes ──> store credit
Consigned item sold ──> Payout to consignor
End of day: Sales + Payments ──> Day close ──matched to──> North batch
```

## Rules that hold everywhere

- Stock can't go below zero, and held stock can't be sold.
- Every sale and payment is in cents and adds up: lines + tax - discounts = total = sum of tenders.
- Store credit and gift cards are money the shop owes, not sales.
- Repeated events from outside (a North webhook, a Whatnot import) do nothing the second time (`seenExternalIds`).
- Customer messages go only to people with consent, and only after staff approve.
