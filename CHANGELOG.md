# Changelog

Newest first. One entry per change that lands on main: date, what changed, and anything someone needs to do (bump `STORE_KEY`, set a Railway variable).

## 2026-12-02 (Whatnot import and North reconcile, PR claude/whatnot-north)
- BACKLOG 30: `src/ledger/whatnot.ts` reads a Whatnot order export into a preview (orders, totals, estimated payout, skipped cancelled rows, problems by row number, warnings when more sold than was held), then imports it all or nothing: one paid Whatnot order per Whatnot order, from the show's held stock. A repeat import does nothing. A SKU that doesn't match is a problem, never a guess by name. Made-up sample file in `src/ledger/fixtures/`.
- BACKLOG 54 (sample data only, waiting on a real North report): `src/ledger/reconcile.ts` matches every North card payment and refund in a shop day to North's settlement by transaction id, gift cards by amount. It reports balanced or names each transaction found on one side only or with a different amount. Also reads North's report (all rows or nothing) and fills each sale's card fee from it.
- `src/ledger/csv.ts`: a CSV reader that handles quoted line breaks, and money to exact cents without floats, for every import.
- Fix: the day close and same-day void now use the shop's day (America/New_York) instead of the UTC date. Before, a card sale after 7 pm (8 pm in summer) counted on the next day's close. New `src/ledger/shopTime.ts`.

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
