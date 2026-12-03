# ADR-0005: One typed contract in zod, shared by server and UI

- Status: Accepted
- Date: 2026-12-02
- Decided by: Claude, for Jeff. Codex to review.

## Context

The server must check every request, imports must check every row from Square, Whatnot and North files, and the UI must know the shape of what comes back. Today the only description of the domain is the TypeScript interfaces in `src/ledger/types.ts`, which vanish at runtime.

## Decision

- `src/contract/` holds zod (v4) schemas for the domain entities (item, lot, slab, sale, trade-in, buy lot, customer, member plan, event, show, payout, day close, staff), for every command input, and for every API request and response.
- The ledger keeps its plain TypeScript interfaces and stays free of dependencies. Each entity schema is locked to its interface by a compile-time test (`src/contract/conformance.test.ts`): if either side changes without the other, `npm run typecheck` fails.
- Command inputs leave out `at` and the actor. The server adds both. A command input that carries a card result (transaction id, fee) is refused by the schema.
- Shared field types: `Cents` (integer), `NonNegCents`, `IsoDateTime`, `IsoDate`, `Id`. Money is never a float or a string in the contract.
- An OpenAPI 3.1 document is generated from the schemas (`z.toJSONSchema`) and served at `/api/openapi.json`, so outside tools and reviewers can read the API without reading the code.

## Why

- zod gives runtime checks and static types from one definition, and v4 emits JSON Schema natively, so no second schema language.
- Locking schemas to the existing interfaces lets us adopt the contract without touching 9,000 lines of tested ledger code.
- Turned down: generating types from SQL (the ledger, not the database, owns the rules); hand-written OpenAPI YAML (drifts from code); putting zod inside the ledger (adds a dependency to the one folder that should have none).

## Consequences

- `zod` becomes a runtime dependency of the app and server.
- Changing an entity means changing the interface, the schema and, if stored, a migration, in one PR.
- Later, once Codex's screens all use `dispatch`, `types.ts` may switch to `z.infer` types; that needs its own ADR.
