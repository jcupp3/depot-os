# Changelog

Newest first. One entry per change that lands on main: date, what changed, and anything someone needs to do (bump `STORE_KEY`, set a Railway variable).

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
