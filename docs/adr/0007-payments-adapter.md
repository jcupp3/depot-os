# ADR-0007: Payments go through one adapter; North in test mode only

- Status: Accepted
- Date: 2026-12-02
- Decided by: Claude, for Jeff. Codex to review.

## Context

The shop is moving from Square to North. North's API access, terminal pairing and settlement reports depend on a merchant setup only Jeff and the shop can do. Rules and tests can't wait for that, and nothing may ever charge a real card by accident.

## Decision

- `server/payments/adapter.ts` defines `PaymentsAdapter`: `charge`, `refund`, `void`, `getSettlement(date)`. Inputs and outputs are zod schemas in `src/contract/payments.ts`, with money in cents.
- Two implementations: `FakePayments` (deterministic, used by tests, local dev and the demo) and `NorthPayments` (North sandbox only). Which one runs is set by `PAYMENTS_PROVIDER=fake|north`, default `fake`.
- `NorthPayments` refuses to start unless `NORTH_ENV=sandbox`. There is no production switch in the code until Phase 3 is signed off by the owner and a new ADR adds it.
- The server calls the adapter, then records its result through a ledger command. The browser never sends a transaction id, amount approved or fee.
- No other processor. Square appears only as a historical import source, never as a payment path.

## Why

- One seam to mock in tests and to swap if North's API shape changes.
- Settlement reports behind the same interface make the daily reconciliation test possible with fake data now and real data later.
- Turned down: calling North straight from route handlers (spreads the dependency, hard to test); taking card results from the browser (anyone could post a fake approval).

## Consequences

- North credentials live only in Railway variables, set by Jeff. The repo has none.
- The real `NorthPayments` waits on North's API docs and sandbox keys (asked in `to-jeff.md`).
