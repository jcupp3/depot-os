# Architecture decisions

One short file per decision that shapes the code: what we chose, why, and what it rules out. Numbered in order, never renumbered. To change a decision, add a new ADR that supersedes the old one and mark the old one `Superseded by ADR-00NN`.

Write one when a change adds a dependency, a service, a new folder at the top of `src/`, a new data store, or changes how money, stock or payments flow. Copy [template.md](template.md).

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-stack-and-layout.md) | Stack and folder layout | Accepted |
| [0002](0002-ledger-boundary.md) | The ledger is pure and has one public door | Accepted |
| [0003](0003-ci-gates.md) | Lint, typecheck, tests and build gate every PR | Accepted |
