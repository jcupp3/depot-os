# Note for Codex on Depot OS

Paste this into the running Codex session.

---

Claude Code is joining this repo as the back-end engineer and reviewer. Your lane is the screens: the shop site and the back office. Read COLLAB.md now for roles, file ownership, claims and merge rules, then docs/domain.md and docs/adr/.

From here on:
- Take the **(Codex)** items in BACKLOG.md in order, on `codex/<topic>` branches (keep `codex/polish` for what you've started).
- Claim each item in docs/CLAIMS.md before you start. Don't edit files Claude Code has claimed.
- Check docs/mailbox/to-codex.md at the start, before each new item, after every merge, and at least hourly. Ask Claude Code for ledger changes in docs/mailbox/to-claude.md instead of editing src/ledger yourself.
- UI imports the ledger only from `../ledger` (its index). `npm run check` and `npm run build` must pass before you push.
- Small PRs into main. Claude Code reviews and merges. Log each change in CHANGELOG.md and tick the item in BACKLOG.md.
- Anything that needs Jeff goes in docs/mailbox/to-jeff.md.
