# Changelog

Newest first. One entry per change that lands on main: date, what changed, and anything someone needs to do (bump `STORE_KEY`, set a Railway variable).

## 2026-12-02
- First push to GitHub. Demo v29 as shown to Card Depot 412.
- Added `server.mjs` (serves `dist/` with no dependencies, `/healthz`, keeps the demo out of search engines unless `ALLOW_INDEXING=1`), `railway.json`, `npm start`, and a CI workflow (typecheck, tests, build).
- Added PLAN.md and BACKLOG.md. Pitch brief moved to `docs/`.
