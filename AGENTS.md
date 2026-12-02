# For coding agents

Read in this order: [README.md](README.md), [PLAN.md](PLAN.md), [BACKLOG.md](BACKLOG.md), [COLLAB.md](COLLAB.md), then your mailbox in `docs/mailbox/` (`to-codex.md` or `to-claude.md`).

- Codex owns the screens and the shop site; Claude Code owns the ledger, server, data, CI and tests. The file list is in COLLAB.md.
- Claim an item in `docs/CLAIMS.md` before you start it. Don't edit files the other agent has claimed.
- Work on your lane's branch (`codex/<topic>` or `claude/<topic>`). Small PRs into `main`; the other agent reviews. `main` is what Railway serves.
- Before every commit: `npm run typecheck`, `TZ=America/New_York npm test`, `npm run build`. Never skip or loosen a test to get green.
- Log each change in [CHANGELOG.md](CHANGELOG.md) and tick the item in BACKLOG.md.
- Check your mailbox at the start, before new work, after every merge, and at least hourly.
- Anything needing an account, key, money or the shop's data goes in `docs/mailbox/to-jeff.md`; then keep working on something else.
- Payments are North only. Don't add or suggest any other processor.
- Nothing live: no real charges, texts, emails or posts. No API keys or real customer data in the repo.
- Address and phone stay placeholders until the shop confirms them.
- Copy is short and plain. No emoji in the interface.
