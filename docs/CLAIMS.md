# Claims

Who is working on what right now. Add a row before you start, remove it when the PR merges. See [COLLAB.md](../COLLAB.md).

| Item | Agent | Branch | Files | Started |
| --- | --- | --- | --- | --- |
| ADR-0004..0009, domain contract | Claude (cloud, took over 2026-12-03) | `claude/architecture` | `docs/adr/`, `docs/domain.md`, `src/contract/` (new), `CHANGELOG.md` | 2026-12-02 |
| 1, 5, 41, 42, 46 (server skeleton) | Claude (cloud, took over 2026-12-03) | `claude/server-skeleton` | `server/` (new), `server.mjs`, `railway.json`, `src/api/` (new), `src/store.ts`, `package.json`, `package-lock.json`, `.github/workflows/ci.yml`, `.oxlintrc.json`, `tsconfig*.json`, `vite.config.ts`, `public/robots.txt`, `README.md` | 2026-12-02 |
| 40 (Playwright e2e) | Claude | `claude/e2e` | `e2e/` (new), `playwright.config.ts` | 2026-12-02 |
| 30 (Whatnot CSV import), 54 (North settlement reconcile) | Claude | `claude/whatnot-north` | `src/ledger/whatnot.ts`, `src/ledger/reconcile.ts` (new), `src/ledger/fixtures/` (new), `src/ledger/index.ts`, `src/ledger/staff.ts`, `src/office/Staff.tsx` (one line: close date uses the shop day, asked for in Codex's PR 3 review), `CHANGELOG.md`, `BACKLOG.md` | 2026-12-02 |
| 43 (CSV import of items and customers) | Claude | `claude/csv-import` | `src/ledger/importCsv.ts` (new), `src/ledger/index.ts`, `CHANGELOG.md`, `BACKLOG.md` | 2026-12-02 |
| 2, 4 | Codex | `codex/demo-welcome` | `src/App.tsx`, `src/DemoBanner.tsx`, `src/DemoBanner.test.tsx`, `src/styles.css`, `index.html`, `seo-head.html`, sharing assets in `public/` (PR 8) | 2026-12-02 |
| 11 (featured cards) | Codex | `codex/home-mobile` | `src/shop/Polish.tsx`, `src/shop/featured-cards.css` (PR 9) | 2026-12-02 |
| 3 | Codex | `codex/navigation` | `src/App.tsx`, `src/BackOffice.tsx`, `src/office/Singles.tsx`, `src/office/Customers.tsx`, `src/navigation.ts`, `src/navigation.test.ts` (PR 10) | 2026-12-02 |
| 31 (phone customer rows) | Codex | `codex/crm-mobile` | `src/office/Customers.tsx` (Everyone row only), `src/office/customer-list.css` | 2026-12-02 |
| 6 | Codex | `codex/load-speed` | `src/App.tsx`, `src/AppShell.tsx`, `src/main.tsx`, `scripts/inline.py`, inline build helper, `src/shop/Home.tsx`, `src/shop/home-sections.css` (PR14); coordinated after PR8/10 | 2026-12-02 |

| 11,31 (sealed-sports phone rows) | Codex | `codex/sealed-mobile` | `src/office/SealedDeals.tsx`, `src/office/sealed-deals.css` (PR12) | 2026-12-03 |
| 10 | Codex | `codex/shop-copy` | `src/Shelf.tsx` (Lounge labels and eyebrow only; PR13) | 2026-12-03 |
| Guided tour | Codex | `codex/guided-tour` | `src/App.tsx`, `src/GuidedTour.tsx`, `src/GuidedTour.test.tsx`, `src/guided-tour.css`; depends on PR10 | 2026-12-03 |
| 9 (checkout UI) | Codex | `codex/web-tax` | `src/Shelf.tsx` (tax display and stored totals), `src/shop/checkout-tax.test.tsx`; sample policy/store key remain Claude-owned | 2026-12-03 |
| 11,23 (sticky header) | Codex | `codex/header-height` | `src/App.tsx` (header ref), `src/useHeaderHeight.ts`, `src/styles.css` (header/nav/cart offsets only); coordinate PR8/10/14 | 2026-12-03 |
