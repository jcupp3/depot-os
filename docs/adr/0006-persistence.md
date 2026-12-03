# ADR-0006: Postgres with a command journal, a state snapshot and read tables

- Status: Accepted
- Date: 2026-12-02
- Decided by: Claude, for Jeff. Codex to review.

## Context

The ledger works on one `LedgerState` and returns a new one. Phase 1 needs durable storage on Railway Postgres, a full history of who did what, safe retries from flaky shop wifi, SQL for reports and reconciliation, and no second copy of the rules. One shop writes a few hundred times a day, with peaks of a few writes a second on a Whatnot night.

## Decision

Postgres is the system of record. Every write runs in one transaction:

1. Lock the shop's row in `ledger_head` (`SELECT ... FOR UPDATE`).
2. If the request's idempotency key is already in `command_journal`, return the stored result and stop.
3. Load the snapshot (`ledger_head.state`, `jsonb`), set the actor from the session, run `runCommand` from `src/ledger` with the server's clock.
4. Write the new snapshot and bump `ledger_head.version`.
5. Append the command (name, input, actor, time, versions before and after, result) to `command_journal`.
6. Append the new log lines to `ledger_log` (unbounded; the in-state log stays capped at 500 for the screens).
7. Refresh the read tables (`items`, `lots`, `sales`, `sale_lines`, `payments`, `trade_ins`, `customers`, `members`, `events`, `shows`, `payouts`, `day_closes`) from the new state, for the rows the command touched.

Migrations are plain numbered SQL files in `server/migrations/` (`0001_init.sql`, ...), applied in order by `server/db/migrate.ts`, recorded with a checksum in `schema_migrations`. A merged migration is never edited; a fix is a new file. Railway runs migrations before each deploy.

Read tables are owned by the projector and never written by anything else. Imports (Square, Whatnot, North settlements) go in as commands, so they hit the same rules and land in the journal.

## Why

- Same rules, same tests: the server runs exactly the code the demo runs.
- The journal is a complete, replayable audit trail. Replaying it from an empty ledger must give the same snapshot, which is a strong test.
- Idempotency keys make retries safe, which matters for card payments on shop wifi.
- One row lock serialises writes. At this shop's volume that costs nothing and removes whole classes of race (two devices selling the last box).
- Turned down: fully normalised tables as the source of truth now (means rewriting every ledger rule as SQL row updates, and two copies of the rules until done); an ORM such as Prisma or Drizzle (the snapshot is one `jsonb` column, the read tables are simple; plain SQL with `pg` is smaller and clearer); an event store product (overkill for one shop).

## Consequences

- Watch the snapshot size. Past about 5 MB or a 150 ms p95 write, split the hottest parts (products, batches, stock) into their own tables with a new ADR. The journal makes that move safe.
- `LedgerState.version` is the snapshot's shape version. A change to the shape needs an upgrade function in the ledger and a test that loads the old shape.
- Reporting queries read the read tables only, never the snapshot.
- Local and CI tests need Postgres: CI runs a `postgres:16` service; locally `docker compose up db` or any Postgres via `DATABASE_URL`.
