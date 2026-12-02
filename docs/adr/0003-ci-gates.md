# ADR-0003: Lint, typecheck, tests and build gate every PR

- Status: Accepted
- Date: 2026-12-02
- Decided by: Jeff, with Claude

## Context

`main` is what Railway serves, and two agents merge into it. Broken builds would reach the live demo.

## Decision

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main` and every pull request: `npm run lint`, `npm run typecheck`, `npm test` (with `TZ=America/New_York`), `npm run build`. A PR merges only when all four pass. `npm run check` runs the first three locally.

Lint is oxlint, pinned, because typescript-eslint doesn't support TypeScript 7 yet. Correctness rules and the ledger boundary are errors. React render-purity and hook-dependency rules are warnings for now (16 at the start); BACKLOG item 36 clears them and then turns warnings into errors.

## Why

- Fast checks (lint and typecheck run in seconds) catch most mistakes before review.
- The click-through flow tests and the crawl catch broken buttons that unit tests miss.

## Consequences

- Never skip, delete or loosen a test or lint rule to get green. Changing a rule needs a new ADR.
- If typescript-eslint adds TypeScript 7 support, a later ADR can switch.
