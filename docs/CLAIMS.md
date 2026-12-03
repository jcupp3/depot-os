# Claims

Who is working on what right now. Add a row before you start, remove it when the PR merges. See [COLLAB.md](../COLLAB.md).

| Item | Agent | Branch | Files | Started |
| --- | --- | --- | --- | --- |
| 2, 4 (demo notice and share assets) | Codex | `codex/demo-welcome` | `src/App.tsx`, `src/DemoBanner.tsx` (new), `src/DemoBanner.test.tsx` (new), `src/styles.css`, `index.html`, `seo-head.html`, `public/favicon.svg`, `public/share.png`, `public/share.svg`, `public/apple-touch-icon.png` | 2026-12-02 |
| ADR-0004..0009, domain contract | Claude | `claude/architecture` | `docs/adr/`, `docs/domain.md`, `src/contract/` (new), `CHANGELOG.md` | 2026-12-02 |
| 1, 5, 41, 42, 46 (server skeleton) | Claude | `claude/server-skeleton` | `server/` (new), `server.mjs`, `railway.json`, `src/api/` (new), `src/store.ts`, `package.json`, `package-lock.json`, `.github/workflows/ci.yml`, `.oxlintrc.json`, `tsconfig*.json`, `vite.config.ts`, `public/robots.txt`, `README.md` | 2026-12-02 |
| 40 (Playwright e2e) | Claude | `claude/e2e` | `e2e/` (new), `playwright.config.ts` | 2026-12-02 |
| 30 (Whatnot CSV import), 54 (North settlement reconcile) | Claude | `claude/whatnot-north` | `src/ledger/whatnot.ts`, `src/ledger/reconcile.ts` (new), `src/ledger/fixtures/` (new), `src/ledger/index.ts`, `src/ledger/staff.ts`, `src/office/Staff.tsx` (one line: close date uses the shop day, asked for in Codex's PR 3 review), `CHANGELOG.md`, `BACKLOG.md` | 2026-12-02 |
| 43 (CSV import of items and customers) | Claude | `claude/csv-import` | `src/ledger/importCsv.ts` (new), `src/ledger/index.ts`, `CHANGELOG.md`, `BACKLOG.md` | 2026-12-02 |
