# Claims

Who is working on what right now. Add a row before you start, remove it when the PR merges. See [COLLAB.md](../COLLAB.md).

| Item | Agent | Branch | Files | Started |
| --- | --- | --- | --- | --- |
| 11 (Visit hours at enlarged text) | Codex | `codex/home-hours-reflow` | `src/styles.css` (Home Visit hours row headings only), scoped changelog and backlog | 2026-12-03 |
| 40 (Playwright e2e) | Claude | `claude/e2e` | `e2e/` (new), `playwright.config.ts` | 2026-12-02 |
| 2, 4 | Codex | `codex/demo-welcome` | `src/App.tsx`, `src/DemoBanner.tsx`, `src/DemoBanner.test.tsx`, `src/styles.css`, `index.html`, `seo-head.html`, sharing assets in `public/` (PR 8) | 2026-12-02 |
| 11 (featured cards) | Codex | `codex/home-mobile` | `src/shop/Polish.tsx`, `src/shop/featured-cards.css` (PR 9) | 2026-12-02 |
| 3 | Codex | `codex/navigation` | `src/App.tsx`, `src/BackOffice.tsx`, `src/office/Singles.tsx`, `src/office/Customers.tsx`, `src/office/Staff.tsx` (controlled tabs only), `src/navigation.ts`, `src/navigation.test.ts` (PR 10) | 2026-12-02 |
| 31 (phone customer rows) | Codex | `codex/crm-mobile` | `src/office/Customers.tsx` (Everyone row only), `src/office/customer-list.css` | 2026-12-02 |
| 6 | Codex | `codex/load-speed` | `src/App.tsx`, `src/AppShell.tsx`, `src/main.tsx`, `scripts/inline.py`, inline build helper, `src/shop/Home.tsx`, `src/shop/home-sections.css` (PR14); coordinated after PR8/10 | 2026-12-02 |

| 11,31 (sealed-sports phone rows) | Codex | `codex/sealed-mobile` | `src/office/SealedDeals.tsx`, `src/office/sealed-deals.css` (PR12) | 2026-12-03 |
| 10 | Codex | `codex/shop-copy` | `src/Shelf.tsx` (Lounge labels and eyebrow only; PR13) | 2026-12-03 |
| Guided tour | Codex | `codex/guided-tour` | `src/App.tsx`, `src/GuidedTour.tsx`, `src/GuidedTour.test.tsx`, `src/guided-tour.css`; depends on PR10 | 2026-12-03 |
| 9 (checkout UI) | Codex | `codex/web-tax` | `src/Shelf.tsx` (tax display and stored totals), `src/shop/checkout-tax.test.tsx`; sample policy/store key remain Claude-owned | 2026-12-03 |
| 11,23 (sticky header) | Codex | `codex/header-height` | `src/App.tsx` (header ref), `src/useStickyHeight.ts`, `src/BackOffice.tsx` (nav ref only), `src/styles.css` (header/nav/cart offsets only); coordinate PR8/10/14 | 2026-12-03 |
| 16 (collection upload) | Codex | `codex/collection-upload` | `src/shop/SellCards.tsx`, `src/shop/collection-template.ts`, `src/shop/collection-upload.test.tsx`, `src/shop/collection-upload.css`; template and upload/reset only | 2026-12-03 |
| Books UI review | Codex | `codex/books-ui` | `src/office/Books.tsx`, `src/office/books.css`, new screen-owned tests; ledger untouched | 2026-12-03 |
| 29 (large collection review) | Codex | `codex/trades-ui` | `src/office/Trades.tsx`, `src/office/trade-list.test.tsx`; per-card offers and accessible 200-card review | 2026-12-03 |
| Import preview safety | Codex | `codex/import-preview` | `src/office/Imports.tsx`, `src/office/Imports.test.tsx`, `src/office/import-picker.css`; latest-file-only preview and keyboard picker (PR28) | 2026-12-03 |
| 25,64 (receipt readability) | Codex | `codex/receipt-ui` | `src/office/Receipt.tsx`, scoped receipt CSS and screen-owned tests; preserve ledger/print/email payloads | 2026-12-03 |
| Report file safety | Codex | `codex/report-uploads` | `src/office/NorthReport.tsx`, `src/office/WhatnotImport.tsx`, `src/office/useReportFile.ts`, scoped CSS and screen tests; latest-file-only report actions | 2026-12-03 |
| Single-card checkout recovery | Codex | `codex/singles-checkout` | `src/shop/SinglesCase.tsx`, `src/shop/showcase.css`, `src/shop/singles-checkout.test.tsx`; explicit unpaid dismissal and modal keyboard behavior | 2026-12-03 |
| 34,64 (History UI) | Codex | `codex/history-ui` | `src/office/History.tsx`, scoped History CSS and screen tests; latest request, retry, search/staff filtering and phone rows | 2026-12-03 |
| 70 (public shop days) | Codex | `codex/shop-day-ui` | `src/shop/Lounge.tsx`, `src/shop/Events.tsx`, `src/shop/shop-day.test.tsx`; PR30 | 2026-12-03 |
| 70 (Tax report month) | Codex | `codex/tax-shop-month` | `src/office/Tax.tsx`, `src/office/tax-shop-month.test.tsx`; Pittsburgh report boundaries, public ledger helpers only | 2026-12-03 |
| 17 (event calendar and dates) | Codex | `codex/event-calendar` | `src/shop/Events.tsx` (in-store SeatCard only), `src/shop/eventCalendar.ts`, `src/shop/eventCalendar.test.tsx`, `src/shop/event-calendar.css`; based on PR30 | 2026-12-03 |
| 23,70 (Today overview) | Codex | `codex/today-ui` | `src/BackOffice.tsx` (Today function/imports only), `src/office/today.css`, `src/office/today.test.tsx`; no header/navigation edits | 2026-12-03 |
| Counter pending actions | Codex | `codex/counter-pending` | `src/BackOffice.tsx` (Counter function/imports only), `src/office/counter-pending.test.tsx`, optional Counter-only CSS; no Today/header/navigation edits | 2026-12-03 |
| Counter integration | Codex | `codex/counter-integration` | PR36 and PR39 into the published demo candidate only: Counter imports/function in `src/BackOffice.tsx`, notice provider in `src/AppShell.tsx`, Counter notice and pending screen tests and styles, scoped verification notes. | 2026-12-03 |
| On-demand Drop Desk in demo integration | Codex | `codex/counter-integration` | `src/AppShell.tsx`, `src/main.tsx`, `src/App.tsx` (typed screen injection/imports only), `src/shop/drops-route.test.tsx`, scoped logs. Built lazy-route checks kept outside the repository. | 2026-12-03 |
| 70 (public hours and dates) | Codex | `codex/public-shop-clock` | `src/shop/storeInfo.ts` (hoursRows), `src/shop/Polish.tsx` (dayParts/import), `src/shop/Home.tsx` (show-day filter/import), `src/shop/public-shop-clock.test.tsx`; separate from featured cards and lazy layout | 2026-12-03 |
| 6 (current-main lazy integration) | Codex | `codex/load-speed-current` | `src/App.tsx`, `src/AppShell.tsx`, `src/main.tsx`, `scripts/inline.py`, `scripts/inline-build.mjs`; preserves current shared gates, coordinate navigation/header/tour injection; old PR14 tree retained | 2026-12-03 |

| 20 (Drops reservation recovery) | Codex | `codex/drop-reservation` | `src/shop/Drops.tsx` (reservation trigger/modal only), `src/shop/drop-reservation.css`, screen-owned reservation tests; no date/ledger changes | 2026-12-03 |
| 21 (live reduced-motion preference) | Codex | `codex/box-motion-current` | `src/shop/BoxSpin.tsx`, `src/shop/box-motion.test.tsx`; stop preview on preference change, preserve manual controls | 2026-12-03 |

| Phone assistant approvals | Codex | `codex/assistant-layout` | `src/office/Assistant.tsx` (CSS import), `src/office/assistant-layout.css`; request text above actions on phones, no ledger changes | 2026-12-03 |

| 70 (grading due dates) | Codex | `codex/grading-shop-day` | `src/office/Grading.tsx` (late status/import), `src/office/Singles.tsx` (grading badge/import), `src/office/grading-shop-day.test.tsx`; separate from controlled navigation; public shopDay only | 2026-12-03 |
| Counter terminal notices | Codex | `codex/counter-notice` | `src/App.tsx` (notice provider/render only), `src/BackOffice.tsx` (Counter outlet only), `src/office/CounterNotice.tsx`, `src/office/counter-terminal.css`, `src/office/counter-notice.test.tsx`; stacked on PR36, coordinate AppShell/header | 2026-12-03 |
| Staging release evening sample dates | Codex | `codex/counter-integration` | `src/ledger/showDeskSample.ts`, `src/ledger/dropSample.ts`, new sample-date regression test only; release-blocking UTC/Pittsburgh inconsistency, no money rules. | 2026-12-03 |
| Evening sample refresh | Codex | `codex/counter-integration` | `src/store.ts` STORE_KEY only, refresh corrected sample dates per BACKLOG. | 2026-12-03 |
| Ledger fixes from PR review: empty bank import, discount rounding, shop month (PR 50) | Claude | `claude/bank-empty-import` | `src/ledger/books.ts`, `src/ledger/membership.ts`, `src/ledger/shopTime.ts`, `src/ledger/reviewFixes.test.ts`, `CHANGELOG.md` | 2026-12-04 |
| Stock list ledger boundary | Codex | `codex/stock-ledger-view` | `src/BackOffice.tsx` (OnHand and ledger import only), screen-owned stock-view test; replace duplicate cost averaging with public stockTable, preserve existing filters and UI | 2026-12-03 |
| 11,20 (Home event date badge) | Codex | `codex/home-calendar-badge` | `src/styles.css` (`.event-card > .cal` only), scoped `CHANGELOG.md` and `BACKLOG.md` entries; separate from the Events page and header | 2026-12-03 |
