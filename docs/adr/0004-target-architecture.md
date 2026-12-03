# ADR-0004: Target architecture and folder layout

- Status: Accepted
- Date: 2026-12-02
- Decided by: Claude (lead architect), for Jeff. Codex to review.
- Supersedes: the "Next" section and folder table of ADR-0001. ADR-0001's demo stack still holds.

## Context

The demo is a browser app: every screen calls ledger functions on a `LedgerState` kept in `localStorage`. Phase 1 needs a real server, Postgres, staff sign-in on the server and North behind an adapter, while Codex keeps shipping screens on the same repo. Without a fixed layout and fixed import directions, business rules will leak into components and the server will grow a second copy of the rules.

(The brief asked for this as "ADR-0002". That number is taken by the ledger boundary, and ADRs are never renumbered, so this is ADR-0004.)

## Decision

Five layers, one direction of imports. Each arrow means "may import".

```
 UI (src/App, src/shop, src/office, src/ui, src/art)   server/ (Hono, pg, adapters)
        │                                                 │      │
        ▼                                                 │      │
 src/api/  (the one typed API client)                     │      │
        │                                                 │      │
        ▼                                                 ▼      │
 src/contract/  (zod schemas: entities, commands, API) ◄──┘      │
        │                                                        │
        ▼                                                        ▼
 src/ledger/  (pure rules over LedgerState; imports nothing outside itself)
```

| Path | What lives there | May import | Lane |
| --- | --- | --- | --- |
| `src/ledger/` | Pure business rules, money in cents, `runCommand` | nothing outside `src/ledger/` | Claude |
| `src/contract/` | zod schemas for entities, command inputs, API requests and responses | `zod`, types from `src/ledger` | Claude |
| `src/api/` | `createApiClient(fetch)`: every server call the UI makes | `src/contract` | Claude |
| `src/store.ts` | State hook: local mode (demo, `localStorage`) or remote mode (API) behind one `dispatch` | `src/ledger` index, `src/api` | Claude |
| UI folders | Screens and components. Call `dispatch(command)` or ledger read helpers. No rules | `src/ledger` index, `src/store`, `src/api` | Codex |
| `server/` | HTTP app, config, Postgres access, migrations, payments adapter, sessions | `src/contract`, `src/ledger` index, its own files. Never UI | Claude |
| `server/migrations/` | Numbered SQL files, applied in order, never edited once merged | | Claude |
| `server/payments/` | `PaymentsAdapter` interface, the fake, and North (test mode) | `src/contract` | Claude |
| `e2e/` | Playwright tests against the built app and server | anything (tests) | Claude |

Rules:

1. **Rules live once.** Any rule about money, stock, members, events or shows is a function in `src/ledger/`. The server and the browser both run that function; neither re-implements it.
2. **Writes are named commands.** A write is `{ name, input }` from the catalog in `src/contract/commands.ts`. The server validates input with zod, adds `at` (server clock) and the actor (session), and runs `runCommand` from the ledger. Local demo mode runs the same `runCommand` in the browser. See ADR-0005 and ADR-0006.
3. **One door to the server.** UI code never calls `fetch` for the API; it goes through `src/api/`. Lint enforces it.
4. **Money from outside is never trusted from the browser.** Card results (transaction id, amount, fee) come from the payments adapter on the server, never from request bodies. See ADR-0007.
5. **The demo keeps working with no server.** Remote mode is switched on by one setting; local mode stays the default until Phase 1 is signed off.

## Why

- The ledger already is pure functions with about 240 tests. Running the same code on the server keeps those tests meaningful and avoids a rewrite.
- One typed contract shared by both sides catches drift at compile time instead of in production.
- Turned down: a separate backend repo (two places for rules, harder for two agents); a full framework such as Next.js or NestJS (more surface than one shop needs; the app is a SPA plus a small API); tRPC (ties the contract to one transport; zod plus a plain HTTP client gives the same types and an OpenAPI file).

## Consequences

- New folders `src/contract/`, `src/api/`, `server/`, `e2e/` are allowed by this ADR. Anything else new at the top of `src/` still needs an ADR.
- Codex moves screens from `run(state => fn(state, ...))` closures to `dispatch({ name, input })` as commands land. Until a screen moves, it keeps working in local mode only.
- `.oxlintrc.json` gets import-direction rules for every row of the table (ADR-0009).
