# Claims

Who is working on what right now. Add a row before you start, remove it when the PR merges. See [COLLAB.md](../COLLAB.md).

| Item | Agent | Branch | Files | Started |
| --- | --- | --- | --- | --- |
| 2, 4 | Codex | `codex/demo-welcome` | `src/App.tsx`, `src/DemoBanner.tsx`, `src/DemoBanner.test.tsx`, `src/styles.css`, `index.html`, `seo-head.html`, sharing assets in `public/` (PR 8) | 2026-12-02 |
| 11 (featured cards) | Codex | `codex/home-mobile` | `src/shop/Polish.tsx`, `src/shop/featured-cards.css` (PR 9) | 2026-12-02 |

| 11,31 (sealed-sports phone rows) | Codex | `codex/sealed-mobile` | `src/office/SealedDeals.tsx`, `src/office/sealed-deals.css` (PR12) | 2026-12-03 |
| 10 | Codex | `codex/shop-copy` | `src/Shelf.tsx` (Lounge labels and eyebrow only; PR13) | 2026-12-03 |
| 16 (collection upload) | Codex | `codex/collection-upload` | `src/shop/SellCards.tsx`, `src/shop/collection-template.ts`, `src/shop/collection-upload.test.tsx`, `src/shop/collection-upload.css`; template and upload/reset, replacement error copy and drag-state review coverage | 2026-12-03 |
| 29 (large collection review) | Codex | `codex/trades-ui` | `src/office/Trades.tsx`, `src/office/trade-list.test.tsx`; per-card offers and accessible 200-card review | 2026-12-03 |
| 25,64 (receipt readability) | Codex | `codex/receipt-ui` | `src/office/Receipt.tsx`, scoped receipt CSS and screen-owned tests; preserve ledger/print/email payloads | 2026-12-03 |
| 23,70 (Today overview) | Codex | `codex/today-ui` | `src/BackOffice.tsx` (Today function/imports only), `src/office/today.css`, `src/office/today.test.tsx`; no header/navigation edits | 2026-12-03 |


| Phone assistant approvals | Codex | `codex/assistant-layout` | `src/office/Assistant.tsx` (CSS import), `src/office/assistant-layout.css`; request text above actions on phones, no ledger changes | 2026-12-03 |

| 70 (grading due dates) | Codex | `codex/grading-shop-day` | `src/office/Grading.tsx` (late status/import), `src/office/Singles.tsx` (grading badge/import), `src/office/grading-shop-day.test.tsx`; separate from controlled navigation; public shopDay only | 2026-12-03 |
| Counter order preview and confirmed creation (Codex request); sample web tax (item 9); Lounge dues (item 61) | Claude | `claude/counter-preview` | `src/ledger/ledger.ts`, `src/ledger/orderPreview.ts` (new), `src/shared.ts`, `src/test/shared.test.tsx`, `src/office/*.test.tsx` (Shared stubs only), `src/ledger/recorded.ts`, `src/ledger/index.ts`, `src/ledger/sample.ts`, `src/store.ts` (STORE_KEY), `src/ledger/membership.ts`, `src/ledger/joinOnline.ts`, `CHANGELOG.md`, `BACKLOG.md` | 2026-12-04 |
