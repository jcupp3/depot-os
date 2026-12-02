
## v19–v21 (Nov 24)
New read-only assistant actions (risk 'read', nothing changes):
- `slab_list`: who is on the slab buyer list and which slabs in the case fit them.
- `find_deals` (`under_pct`, default 20): sample listings held up against the shop's own comps, shipping included. Never bids or buys.
- `ask_depot` (`question`): plain-word questions about sales, profit, best sellers, stock, low or old stock, stock value, the slab list, events and members. Returns `{topic, answer, figures, lines, basis, open}`.
Daily list adds `slabs` (slabs in the case that someone on the slab list asked for).
Storefront: new src/shop/Polish.tsx (hero hand, counts, ticker, tiles, event cards, footer). Shelf.tsx and the Shelf CSS were not touched. `.foil` still works on any card.
Storage key is now depot-os-demo-v18.

## v24 (Nov 25): two small changes needed in src/Shelf.tsx (Dot's file)
1. Website sales tax. In the product drawer, figure tax with `taxPreview(s, { channel: 'web', subtotalCents: subtotal, exempt: !!p.noTax })` from `./ledger/tax`, add a "Sales tax 7%" line above "Total for pickup", and in `approve()` pay `orderTotal(order)` (from `./ledger/ledger`) instead of the local `total`. Show `orderTotal(order)` on the North terminal and the paid line too. Once that's in, sample.ts flips `policies.tax.webOrders` to true (one line), and website orders get the same 7% the counter charges.
2. Rename "Collectors Club" to "Lounge" in the two labels ("Lounge price", "I'm a Lounge member").
Everything else on the site already pays the order's own total, so nothing else changes. Storage key is now depot-os-demo-v24.
