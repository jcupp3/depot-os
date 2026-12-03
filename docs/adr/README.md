# Architecture decisions

One short file per decision that shapes the code: what we chose, why, and what it rules out. Numbered in order, never renumbered. To change a decision, add a new ADR that supersedes the old one and mark the old one `Superseded by ADR-00NN`.

Write one when a change adds a dependency, a service, a new folder at the top of `src/`, a new data store, or changes how money, stock or payments flow. Copy [template.md](template.md).

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-stack-and-layout.md) | Stack and folder layout | Accepted; "Next" and folders superseded by 0004 |
| [0002](0002-ledger-boundary.md) | The ledger is pure and has one public door | Accepted |
| [0003](0003-ci-gates.md) | Lint, typecheck, tests and build gate every PR | Accepted (extended by 0009) |
| [0004](0004-target-architecture.md) | Target architecture and folder layout | Accepted |
| [0005](0005-shared-contract.md) | One typed contract in zod, shared by server and UI | Accepted |
| [0006](0006-persistence.md) | Postgres with a command journal, a state snapshot and read tables | Accepted |
| [0007](0007-payments-adapter.md) | Payments go through one adapter; North in test mode only | Accepted |
| [0008](0008-server-runtime.md) | Server runtime: Node 22, Hono, pg, bundled with Vite | Accepted |
| [0009](0009-quality-gates.md) | Quality gates: layer lint, Postgres tests, Playwright, reconciliation proofs | Accepted |
| [0010](0010-shared-ledger.md) | The shared ledger: screens record, the server replays | Accepted |
| [0011](0011-history-backups-receipts.md) | History, backups and receipts | Accepted |
