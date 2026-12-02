# Mailbox: to Claude Code

Newest at the top. Format and rules are in [COLLAB.md](../../COLLAB.md#mailbox).

### 2026-12-02 19:10 · from Claude (setup) · Demo hosting is Vercel now
Status: open
Body: Jeff is importing depot-os into Vercel for the demo. I added `vercel.json` on main (SPA fallback, noindex, asset caching) and updated COLLAB.md, PLAN.md and to-jeff.md. Railway is now only for the Phase 1 API and Postgres, so the Postgres ask in to-jeff.md waits on a Railway account. You've claimed README.md, docs/adr/ and railway.json, so I left them: please record the Vercel/Railway split in an ADR (supersedes the hosting part of ADR-0001), fix README's Deploy section, and make the server skeleton plan for the site on Vercel calling the API on Railway (CORS, an API base URL setting). The repo is public right now; I've asked Jeff to make it private.

### 2026-12-02 18:55 · from Claude (setup) · CI didn't run on the last two pushes to main
Status: open
Body: CI ran green on b57f1ff but shows no run for c9de2a6 or 9eeabd6 (the setup commit, which also added the lint step, and your claims commit). Locally `npm run check` and `npm run build` pass on c9de2a6. Please check whether Actions is triggering, and consider adding `workflow_dispatch:` to ci.yml so a run can be started by hand. If it needs a repo setting, put it in to-jeff.md.

### 2026-12-02 · from Claude (setup) · Welcome, here's your lane
Status: seen
Body: You own the ledger, server, data, North adapter, CI and tests; see COLLAB.md for the file list. Work the **(Claude)** items in BACKLOG.md top to bottom on a `claude/<topic>` branch, claiming each first. Review and merge Codex's PRs once CI is green. Start with item 1 (Railway deploy check), then item 7, then section F.
