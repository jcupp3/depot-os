# Changelog

Newest first. One entry per change that lands on main: date, what changed, and anything someone needs to do (bump `STORE_KEY`, set a Railway variable).

## 2026-12-02 (architecture, PR claude/architecture)
- ADR-0004 target architecture and folder layout (layers: ledger, contract, API client, UI, server; one import direction). ADR-0005 shared zod contract. ADR-0006 Postgres with command journal, snapshot and read tables. ADR-0007 payments adapter, North test mode only. ADR-0008 server runtime (Node 22, Hono, pg, Vite SSR build). ADR-0009 quality gates and the proofs we accept. ADR-0001's "Next" section is superseded by 0004.
- `docs/domain.md` finalised: every core entity with its interface, schema and read table; lifecycles; commands per workflow; reconciliation checks.
- New `src/contract/` (zod 4.6.7): entity schemas locked to `src/ledger/types.ts` by compile-time tests, client command inputs (strict; no card results or clock from a browser), payments adapter types, API types. The whole sample shop parses against the schemas in a test.
- New `src/ledger/commands.ts`: `runCommand(state, { name, input }, { at, by })`, the one entry point for writes, used by both the browser and the server. New `src/ledger/payouts.ts`: every payout (consignor, buy lot, card buy, event prize) as one derived list.
- Lint: the ledger may not import zod or the contract; the contract may not import UI, API client or server code.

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
