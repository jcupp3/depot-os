# Depot OS domain

The words we use, what each one means in the shop, its schema, its table, and the rules that always hold. Status: **locked** for Phase 1 (2026-12-02). Changing an entity means changing its interface, its schema and, if stored, a migration, in one PR (ADR-0005).

Where each thing is defined:

| Layer | File | What |
| --- | --- | --- |
| Rules | `src/ledger/types.ts` | TypeScript interfaces the rules work on. The whole shop is one `LedgerState` |
| Contract | `src/contract/entities.ts` | zod schemas, one per entity, locked to the interfaces by `src/contract/conformance.test.ts` |
| Commands | `src/ledger/commands.ts`, `src/contract/commands.ts` | Every write, by name. The ledger side runs it; the contract side checks what a client may send |
| Storage | `server/migrations/` | Postgres tables (ADR-0006): the journal and snapshot, plus read tables named below |

## Money, time and ids

- **Money is integer cents** everywhere: rules, schemas (`Cents`, `NonNegCents`), API, database (`bigint`). Never a float, never a string. Percent is `Pct` (0 to 100); tax rates are basis points (`Bps`, 700 = 7%).
- **Time** is an ISO 8601 timestamp in UTC (`IsoDateTime`). A shop day is `YYYY-MM-DD` in America/New_York (`IsoDate`). Rules take the time as an argument; the server's clock decides it, never the browser (ADR-0002, ADR-0004).
- **Ids** are made by the ledger (`ord_00a1`, `bat_00b2`) from `LedgerState.seq`. Outside ids (a Whatnot order, a North transaction, a Square payment) are kept as `externalId` or `transactionId` and are never reused as our ids.

## The core entities

| Entity | Means | Interface | Schema | Read table |
| --- | --- | --- | --- | --- |
| **Item** | Anything on the price list: a sealed box or pack, a single, a slab, a supply. One row per thing, not per copy | `Product` | `Item` | `items` |
| **Single** | A raw card: game, set, number, condition (NM, LP, MP, HP, DMG) | `Product`, `kind: 'raw'` | `Single` | `items` |
| **Slab** | A graded card in a case: grader (PSA, BGS, CGC, SGC), grade, cert | `Product`, `kind: 'graded'` | `Slab` | `items` |
| **Lot** | Units of one item that came in together at one cost. Oldest lot sells first, so cost per unit and profit are exact | `Batch` + `BatchStock` | `Lot`, `LotStock` | `lots` |
| **Sale** | An order on one channel (counter, web, Whatnot): lines, tax, payment, fulfillment. Each line takes units from lots | `Order`, `OrderLine`, `Allocation`, `Payment`, `Tender` | `Sale`, `SaleLine`, `Allocation`, `Payment`, `Tender` | `sales`, `sale_lines`, `payments` |
| **Return** | Units coming back from a sale, with seal check and refund or credit | `Return` | `Return` | (journal only for now) |
| **Trade-in** | A customer's list of cards to sell to the shop, typed or uploaded before they come in | `TradeRequest` | `TradeIn` | `trade_ins` |
| **Buy lot** | A collection or bulk bought over the counter, its price split across what came in | `BuyLot`, `LotHit`, `LotBulk` | `BuyLot` | `trade_ins` (`lot_id`), `payouts` |
| **Customer** | A person the shop knows: contact, consent per channel, store credit, points, want list | `Customer`, `Consent` | `Customer` | `customers` |
| **Member** | A customer on a Lounge plan, billed on North, with perks and a renewal date. A view over `Customer`, not its own record | `Customer.member/planId/renewsOn`, `MemberPlan` | `Member`, `MemberPlan` | `members` |
| **Event** | A tournament, prerelease or league night: seats (as ticket stock), check-in, pairings, prizes as store credit | `StoreEvent`, `EventEntry`, `EventRound`, `Pairing` | `StoreEvent` | `events` |
| **Whatnot show** | A live stream. Units are held for it so the counter and website can't sell them; after the show, sales are recorded and leftovers released | `Show`, `BatchStock.reserved` | `Show` | `shows` |
| **Payout** | Money paid out of the drawer (cash) or owed as store credit: consignor share, buy lot, single card buy, event prize | `Payout` (derived by `payouts()`) | `Payout` | `payouts` |
| **Day close** | End of day: expected vs counted cash, card total and count to match North's batch | `DayClose` | `DayClose` | `day_closes` |

Supporting entities, same pattern: `GiftCard`, `Layaway`, `ConsignmentSale`, `Comps` (market prices), `StaffMember` (the API shows `StaffPublic`; the PIN hash never leaves the server), `LogEntry`, `Campaign`, `SlabWant`, `Submission` (grading), `DropDeskState`.

## Lifecycles

```
Sale       awaiting_payment ──pay──> paid ──(return lines)──> paid, with Returns
                  └──cancel──> cancelled            (held units go back to available)
Trade-in   new ──> seen ──> bought (a Buy lot was received from it)
             └────────────> declined
Buy lot    draft ──receive──> received      (cost split onto new lots; payout recorded)
Show       planned ──release──> ended       (unsold units back on sale if confirmed sealed, else to Inspect)
Event      planned ──> running ──> done      ──> prizes paid as store credit
             └──────────────> cancelled
Member     guest ──join (dues paid on North)──> member ──renew / end──> member / guest
Day        open ──close (manager or owner, note if over or short)──> closed (once per date)
```

## How the pieces connect

```
Supplier ──receive──> Lot ──> Item <──price── Comps
                       │        │
            hold for   │        ├──> Sale (counter / web / Whatnot) ──> Payment (North, via the adapter)
            a Show  ───┘        │         └──> Return
                                │
Customer ──trade-in──> Buy lot ─┘ ──> Payout (cash or credit)
    │                                Customer ──> Member (Lounge, dues on North)
    └──> Want list / Slab want ──alerts──> Customer (only if they opted in, staff approve)

Event ──seats──> Sale;  prizes ──> Payout (credit)
Consigned item sold ──> Payout to consignor
End of day: Sales + Payments + cash Payouts ──> Day close ──matched to──> North settlement
```

## Writes are commands

Every change is a named command with plain JSON input. The caller supplies the time and the actor; the input never does.

| Workflow | Commands |
| --- | --- |
| Sell | `order.create`, `order.pay`, `order.cancel` |
| Buy a collection | `trade.request`, `lot.fromTrade` or `lot.create`, `lot.update`, `lot.receive` |
| List a slab or single | `card.buy` (bought over the counter), or `product.add` + `stock.receive`; `product.setPrice` |
| Run a Whatnot show | `show.create`, `show.reserve`, `show.release` (sales import comes with BACKLOG 30) |
| Join the Lounge | `lounge.join` from a client; the server runs `lounge.startJoin`, charges through the payments adapter, then `lounge.finishJoin` or `lounge.cancelJoin` |
| Close the day | `day.close`, `day.setFloat` |

A client may only send what `src/contract/commands.ts` allows. Those schemas are `strict`, so an extra field (a transaction id, a fee, `at`) is refused, and Whatnot sales can't be posted from a browser.

## Rules that hold everywhere

- Stock can't go below zero, and units held for a show or an open order can't be sold.
- Every unit of a lot is in exactly one place: available, held for an order, reserved for a show, waiting inspection, or damaged.
- Every sale adds up: lines + tax - discounts + shipping = total = card or cash + other tenders.
- Store credit and gift cards are money the shop owes, not sales.
- A repeated outside event (a North webhook, a Whatnot or Square import row, a retried command) does nothing the second time (`seenExternalIds`, idempotency keys).
- Card results (transaction id, amount approved, fee) come from the payments adapter on the server, never from a request body.
- Customer messages go only to people with consent, and only after staff approve.
- Every change writes a log line with who and when; the server also keeps every command in `command_journal`.

## Reconciliation

These are the checks that prove the ledger is right against outside records (ADR-0009).

| Check | Ledger side | Outside side | Must match |
| --- | --- | --- | --- |
| Daily card total | `daySheet(date).northCents`, `northCount` | North settlement for the business date: gross, count | To the penny, and count for count |
| Card fees | Sum of `Payment.feeCents` for the day | North settlement fees | To the penny once fees are filled in |
| Cash drawer | `daySheet(date).expectedCashCents` | The manager's count | Over or short is recorded with a note |
| Square history | Imported orders per day: gross, tax, discounts, refunds | Square's sales summary for the same days | Per day, to the penny |
| Whatnot shows | Show orders and channel fees | Whatnot order export and payout | Per show |
