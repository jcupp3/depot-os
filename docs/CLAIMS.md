# Claims

Who is working on what right now. Add a row before you start, remove it when the PR merges. See [COLLAB.md](../COLLAB.md).

| Item | Agent | Branch | Files | Started |
| --- | --- | --- | --- | --- |
| ADR-0004..0009, domain contract | Claude | `claude/architecture` | `docs/adr/`, `docs/domain.md`, `src/contract/` (new), `CHANGELOG.md` | 2026-12-02 |
| 1, 5, 41, 42, 46 (server skeleton) | Claude | `claude/server-skeleton` | `server/` (new), `server.mjs`, `railway.json`, `src/api/` (new), `src/store.ts`, `package.json`, `package-lock.json`, `.github/workflows/ci.yml`, `.oxlintrc.json`, `tsconfig*.json`, `vite.config.ts`, `public/robots.txt`, `README.md` | 2026-12-02 |
| 40 (Playwright e2e) | Claude | `claude/e2e` | `e2e/` (new), `playwright.config.ts` | 2026-12-02 |
| 30 (Whatnot CSV import), 54 (North settlement reconcile) | Claude | `claude/whatnot-north` | `src/ledger/whatnot.ts`, `src/ledger/reconcile.ts` (new), `src/ledger/fixtures/` (new), `src/ledger/index.ts`, `src/ledger/staff.ts`, `src/office/Staff.tsx` (one line: close date uses the shop day, asked for in Codex's PR 3 review), `CHANGELOG.md`, `BACKLOG.md` | 2026-12-02 |
| 43 (CSV import of items and customers) | Claude | `claude/csv-import` | `src/ledger/importCsv.ts` (new), `src/ledger/index.ts`, `CHANGELOG.md`, `BACKLOG.md` | 2026-12-02 |
| Sealed sports deal finder (Jeff asked Dec 3) | Claude | `claude/sealed-deals` | `src/ledger/sealedDeals.ts` (new), `src/ledger/sealedSample.ts` (new), `src/ledger/sealedDeals.test.tsx` (new), `src/ledger/index.ts`, `src/ledger/assist.ts`, `src/office/SealedDeals.tsx` (new, a Codex-lane screen, claimed here), `src/office/DealFinder.tsx` (adds the Sealed sports switch), `CHANGELOG.md` | 2026-12-03 |
| CRM (customer stages, timeline, notes, audiences, flows, results, duplicates) | Claude | `claude/crm` | `src/ledger/crm.ts` (new), `src/ledger/crmSample.ts` (new), `src/ledger/crm.test.ts` (new), `src/ledger/marketing.ts`, `src/ledger/types.ts` (new optional fields only), `src/ledger/sample.ts` (one line), `src/ledger/index.ts`, `src/office/Crm.tsx` (new), `src/office/crm.test.tsx` (new), `src/office/Customers.tsx`, `CHANGELOG.md`, `BACKLOG.md` | 2026-12-03 |
