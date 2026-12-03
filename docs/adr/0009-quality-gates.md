# ADR-0009: Quality gates: layer lint, Postgres tests, Playwright, reconciliation proofs

- Status: Accepted
- Date: 2026-12-02
- Decided by: Claude, for Jeff. Codex to review.
- Extends: ADR-0003 (adds gates; removes none).

## Context

ADR-0003 gates every PR on lint, typecheck, unit tests and build. The new layers (ADR-0004) and the server need their own gates, and "it works" has to be proven against the shop's real numbers, not asserted by either agent.

## Decision

CI (`.github/workflows/ci.yml`) has three jobs, all required:

1. **check**: lint (oxlint, with the import directions of ADR-0004 as errors), typecheck (app and server), unit tests (`TZ=America/New_York`), build (app and server).
2. **db**: the server's integration tests against a `postgres:16` service: migrations apply from empty and twice in a row, the command endpoint, idempotency, health and readiness. `REQUIRE_DB=1` makes a missing database a failure, not a skip.
3. **e2e**: Playwright against the built app served by the built server: checkout, trade-in, Lounge join and close-of-day count.

Every ledger rule has a unit test. Every command in the catalog has a test that runs it through `runCommand` and one that runs it through the HTTP endpoint.

Proofs we accept as "right", beyond either agent saying so:
- CI green on every PR.
- Daily totals from the ledger reconcile to the penny with a North settlement report (a test per real report file Jeff provides, made-up data until then).
- Imported Square history gives the same sales totals Square showed, per day.
- A staff member finishes the five core workflows (sell, buy a collection, list a slab, run a Whatnot show, close the day) in a timed script without help.

## Why

- Import-direction lint is the only thing that keeps layers apart once two agents move fast.
- A database job catches migration and SQL mistakes unit tests can't see.
- Playwright runs a real browser against the real server build, which the mini-DOM tests can't.

## Consequences

- CI takes a few minutes longer. The three jobs run in parallel.
- Real exports from the shop become test fixtures only after names, emails, phones and card numbers are removed; raw files never go in the repo.
