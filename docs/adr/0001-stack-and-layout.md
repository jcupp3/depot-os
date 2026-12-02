# ADR-0001: Stack and folder layout

- Status: Accepted. The "Next" section and the folder table are superseded by ADR-0004.
- Date: 2026-12-02
- Decided by: Jeff, with Claude

## Context

Depot OS started as a browser-only demo for Card Depot 412. It now lives in a private repo, is served from Railway, and two coding agents build on it at once. The stack and layout need to be written down so neither agent drifts.

## Decision

**Today (demo):**
- React 19, TypeScript, Vite, Vitest. Node 22 or newer.
- All state in the browser (`localStorage`, key in `src/store.ts`), built from sample data in `src/ledger/sample.ts`.
- Served by `server.mjs` (no dependencies) on Railway from `main`, per `railway.json`.

**Next (real system, Phase 1 onward), per PLAN.md:**
- One Railway project: a Node API in `server/` that serves `dist/` and runs the same ledger functions, plus Railway Postgres.
- Photos in Cloudflare R2. Payments on North only. Card photo reading on the Claude API. Texts on Twilio, later.
- The website stays in the same app. Vercel only if a later ADR says so.

**Folders:**

| Path | What lives there | Lane |
| --- | --- | --- |
| `src/ledger/` | Pure business rules over `LedgerState`: money, stock, orders, trades, members, events, shows. Public door is `src/ledger/index.ts` | Claude |
| `src/office/`, `src/BackOffice.tsx` | Back office screens | Codex |
| `src/shop/`, `src/Shelf.tsx` | Public shop site | Codex |
| `src/ui.tsx`, `src/art.tsx`, `src/styles.css` | Shared UI pieces, card art, styles | Codex |
| `src/store.ts` | Loads and saves state; later talks to the API | Claude |
| `src/pricing.ts`, `src/catalog.ts` | Market price lookups; sample catalog | Claude |
| `src/test/` | Mini DOM, click-through harness, flow and crawl tests | Claude |
| `server.mjs`, `server/` (Phase 1) | HTTP server, API, migrations | Claude |
| `docs/` | Plan support: ADRs, domain glossary, mailbox, claims, prompts | Both |

## Why

- The ledger was written as pure functions from the start, so it moves to a server without a rewrite and stays testable without a browser.
- One host (Railway) for app and database keeps one bill and one deploy until there is a reason for more.
- No router, state library or UI kit yet: the app is small enough that each would add weight before it adds value. Revisit with an ADR.

## Consequences

- Any new top-level folder in `src/`, any new runtime dependency, or any new service needs an ADR.
- `src/catalog.ts` is sample data that the ledger's sample builder imports. It moves under `src/ledger/` when real catalog data arrives (Phase 2).
