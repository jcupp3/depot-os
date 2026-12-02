# ADR-0002: The ledger is pure and has one public door

- Status: Accepted
- Date: 2026-12-02
- Decided by: Jeff, with Claude

## Context

Two agents work at once, one on screens and one on rules and data. If screens reach into ledger internals, or the ledger picks up UI code, every change crosses lanes and the server move in Phase 1 gets harder.

## Decision

1. Everything in `src/ledger/` is pure: it takes a `LedgerState` and inputs and returns a new state or a value. No React, no DOM, no `localStorage`, no network, no imports from UI folders (`src/office`, `src/shop`, `src/ui`, `src/art`, `App`, `BackOffice`, `Shelf`, `store`, `main`).
2. Money is integer cents. Bad input throws `LedgerError`. Every change writes a log line.
3. UI code imports the ledger only through `src/ledger/index.ts` (`import { createOrder } from '../ledger'`), never `../ledger/orders` directly. Tests may import inner files.
4. The current time comes in as an argument (`at` or `now`), not from `Date.now()` inside a rule, so tests and the server agree. Sample builders may read the clock. A few rules still read it today (`showDesk`, `askDepot`, `dealFinder`, `customers`, `siteCheck`, `reports`); BACKLOG item 47 moves them to an argument.
5. UI changes go through `run(fn, toast)` so a broken rule shows a message instead of breaking the page.

The lint config (`.oxlintrc.json`) enforces 1 and 3 on every PR.

## Why

- Screens and rules can change independently, which is what lets two agents work in parallel.
- The same ledger code will run in the browser and on the server, so the tests cover both.

## Consequences

- A new ledger file must be exported from `src/ledger/index.ts`.
- Something the UI needs that isn't in the index is a mailbox request to the ledger owner, not a deep import.
- `siteCheck` moved from `src/office/` to `src/ledger/` on 2026-12-02 because it is a pure rule.
