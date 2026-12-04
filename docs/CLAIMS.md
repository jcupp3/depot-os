# Claims

Who is working on what right now. Add a row before you start, remove it when the PR merges. See [COLLAB.md](../COLLAB.md).

| Item | Agent | Branch | Files | Started |
| --- | --- | --- | --- | --- |
| 13 (phone case controls) | Codex | `codex/case-phone-spacing` | `src/styles.css` (mobile `.shop-tools .grow-field` flex sizing only); remove empty vertical space above the card filters | 2026-12-04 |
| 6 (local font delivery) | Codex | `codex/local-fonts` | `index.html` (font links only), `src/styles.css` (font import only), `src/fonts.css`, `src/assets/fonts/`, `public/font-licenses/`, `scripts/inline-build.mjs`, `scripts/inline.py` (font portability only), `vite.config.ts` (font asset emission only), `docs/adr/0012-local-font-assets.md`, `docs/adr/README.md`; preserve PR8 metadata/banner separately | 2026-12-04 |
| 6 (sticky header performance) | Codex | `codex/sticky-height-performance` | `src/useStickyHeight.ts`, `src/useStickyHeight.test.tsx`; observer height without synchronous mount layout; preserve sticky offsets | 2026-12-04 |
| 13, 16 (Magic and One Piece choices) | Codex | `codex/card-game-options` | `src/shop/SinglesCase.tsx` (game chips only), `src/shop/SellCards.tsx` (game options only, separate from PR19 upload flow), `src/shop/card-game-options.test.tsx` | 2026-12-04 |
| Phone Counter review | Codex | `codex/counter-phone-review` | `src/BackOffice.tsx` (Counter only), `src/office/counter-phone.css`, `src/office/counter-phone-review.test.tsx`; sale review shortcut only (PR51) | 2026-12-04 |
| Sealed checkout dismissal | Codex | `codex/sealed-checkout-release` | `src/Shelf.tsx` (ProductDrawer cancellation/close only; separate from PR13 labels), `src/shop/sealed-checkout-close.test.tsx`; release unpaid holds on explicit dismissal and keep failed cancellation retryable | 2026-12-04 |
| 2, 4 | Codex | `codex/demo-welcome` | `src/AppShell.tsx` (existing banner condition only), `README.md` (share-domain cutover note), `src/DemoBanner.tsx`, `src/DemoBanner.test.tsx`, `src/styles.css`, `index.html`, `seo-head.html`, sharing assets in `public/` (PR 8) | 2026-12-02 |
| 11 (featured cards) | Codex | `codex/home-mobile` | `src/shop/Polish.tsx`, `src/shop/featured-cards.css` (PR 9) | 2026-12-02 |

| 11,31 (sealed-sports phone rows) | Codex | `codex/sealed-mobile` | `src/office/SealedDeals.tsx`, `src/office/sealed-deals.css`, `src/office/sealed-layout.test.tsx` (PR12 refresh) | 2026-12-03 |
| 10 | Codex | `codex/shop-copy` | `src/Shelf.tsx` (Lounge labels and eyebrow only; PR13) | 2026-12-03 |
| 16 (collection upload) | Codex | `codex/collection-upload` | `src/shop/SellCards.tsx`, `src/shop/collection-template.ts`, `src/shop/collection-upload.test.tsx`, `src/shop/collection-upload.css`; template and upload/reset only | 2026-12-03 |
| 29 (large collection review) | Codex | `codex/trades-refresh` | `src/office/Trades.tsx`, `src/office/trade-list.test.tsx`; per-card offers and accessible 200-card review (PR47 refresh) | 2026-12-03 |
| 25,64 (receipt readability) | Codex | `codex/receipt-ui` | `src/office/Receipt.tsx`, scoped receipt CSS and screen-owned tests; preserve ledger/print/email payloads | 2026-12-03 |
| 23,70 (Today overview) | Codex | `codex/today-ui` | `src/BackOffice.tsx` (Today function/imports only), `src/office/today.css`, `src/office/today.test.tsx`; no header/navigation edits | 2026-12-03 |


| Phone assistant approvals | Codex | `codex/assistant-layout` | `src/office/Assistant.tsx` (CSS import), `src/office/assistant-layout.css`; request text above actions on phones, no ledger changes | 2026-12-03 |

| 70 (grading due dates) | Codex | `codex/grading-shop-day` | `src/office/Grading.tsx` (late status/import), `src/office/Singles.tsx` (grading badge/import), `src/office/grading-shop-day.test.tsx`; separate from controlled navigation; public shopDay only | 2026-12-03 |
| Counter order preview and confirmed creation (Codex request); sample web tax (item 9); Lounge dues (item 61) | Claude | `claude/counter-preview` | `src/ledger/ledger.ts`, `src/ledger/orderPreview.ts` (new), `src/shared.ts`, `src/test/shared.test.tsx`, `src/office/*.test.tsx` (Shared stubs only), `src/ledger/recorded.ts`, `src/ledger/index.ts`, `src/ledger/sample.ts`, `src/store.ts` (STORE_KEY), `src/ledger/membership.ts`, `src/ledger/joinOnline.ts`, `CHANGELOG.md`, `BACKLOG.md` | 2026-12-04 |
