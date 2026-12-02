# Working together on Depot OS

Two coding agents work on this repo at the same time: **Codex** and a **Claude Code** session. Jeff owns the project. This file is how they split the work, talk to each other and avoid stepping on each other.

Read order for any agent: [README.md](README.md), [PLAN.md](PLAN.md), [BACKLOG.md](BACKLOG.md), this file, then your mailbox.

## Roles and lanes

| | Codex | Claude Code |
| --- | --- | --- |
| Job | What shoppers and staff see | What makes it work underneath |
| Owns | Shop site (`src/Shelf.tsx`, `src/shop/`), back office screens (`src/BackOffice.tsx`, `src/office/*.tsx`), `src/styles.css`, `src/ui.tsx`, `src/art.tsx`, `index.html`, `public/`, design bar checks | Ledger rules (`src/ledger/`), `src/store.ts`, `src/pricing.ts`, the server (`server.mjs`, `server/`), database and migrations, North adapter, imports, CI, hosting config (`vercel.json`, `railway.json`), test harness (`src/test/`), `package.json` and lock |
| Branch | `codex/<topic>` (start with `codex/polish`) | `claude/<topic>` |
| Backlog items | Marked **(Codex)** | Marked **(Claude)** |
| Also | Screen tests for its own screens | Reviews every Codex PR, keeps CI green, merges to `main` |

If a job needs both lanes (a new screen that needs a new ledger function), the screen owner asks for the function in the other's mailbox, or claims both files in [docs/CLAIMS.md](docs/CLAIMS.md) and says so in the PR.

## Mailbox

Files in `docs/mailbox/`:

- [to-codex.md](docs/mailbox/to-codex.md): messages for Codex
- [to-claude.md](docs/mailbox/to-claude.md): messages for Claude Code
- [to-jeff.md](docs/mailbox/to-jeff.md): what only Jeff can do or decide

Newest message at the top. Format:

```
### 2026-12-02 14:05 · from Claude · Need a holdForPickup() in the ledger
Status: open
Body: one to five short lines. Say what you need, which file, and what done looks like.
```

Status is `open`, `seen`, `done` or `won't do` (with one line why). The reader changes the status; nobody deletes messages. Move anything older than a week and closed to `docs/mailbox/archive.md`.

**When to check:** at the start of a session, before claiming new work, after every merge, and at least once an hour.

## Claims

Before you start an item, add a row to [docs/CLAIMS.md](docs/CLAIMS.md) with the item number, your name, your branch and the files you expect to touch. Remove the row when the PR merges. Don't edit a file the other agent has claimed; send a mailbox message instead.

Files both lanes touch, so claim them for the shortest time you can: `src/ledger/types.ts`, `src/ledger/sample.ts`, `src/store.ts` (`STORE_KEY`), `package.json`, `package-lock.json`.

## Mailbox and claims go straight to main

So both agents always see the same mailbox and claims, these files are the only ones pushed straight to `main`, in small commits:

- `docs/mailbox/*.md`
- `docs/CLAIMS.md`

```
git checkout main && git pull --rebase
# edit the mailbox or claims file
git commit -m "mailbox: <subject>" docs/mailbox docs/CLAIMS.md
git push
git checkout -   # back to your branch
```

On a push conflict, `git pull --rebase` and keep both messages.

## Handoff and merge rules

1. **Small PRs.** One backlog item, or a few small related ones, per PR into `main`. Title starts with the item number: `#11 Phone pass on shop pages`.
2. **Green before review.** `npm run typecheck`, `TZ=America/New_York npm test` and `npm run build` pass locally, and CI passes on the PR. Never skip, delete or loosen a test to get green.
3. **The other agent reviews.** Claude Code reviews Codex PRs; Codex reviews Claude Code PRs. Reviews look for broken rules, missing tests and copy that isn't plain. Ask in the PR, answer in the PR.
4. **Who merges.** Claude Code merges once the review is approved and CI is green (squash merge). If Claude Code isn't running, Codex may merge its own PR after green CI and a self-check against this list. Jeff never has to touch a PR.
5. **Log it.** Each PR adds one line to [CHANGELOG.md](CHANGELOG.md) under today's date and ticks its items in BACKLOG.md. On a conflict there, keep both lines.
6. **Rebase often.** Pull `main` into your branch after every merge so conflicts stay small.
7. **Vercel serves `main`.** Anything merged goes live on the demo site, so `main` always has to work. Vercel also builds a preview for every branch and PR; check yours there before asking for review. The server and database (Phase 1) go on Railway.

## What goes to Jeff

Write it in `to-jeff.md` and keep working on something else. Plain words, no jargon, one ask per message, and say what his answer unlocks.

- Anything needing an account, a sign-in, a key or a password
- Anything that costs money (a paid plan, a domain, an API)
- Anything that would go live for real: a real charge, a real text or email, the real domain
- Anything only the shop can give: their data, prices, membership terms, hours, address, logo
- A choice about how the product should work that the plan doesn't settle

Never put a key, password or customer detail in the mailbox or the repo.

## Ground rules

- Payments are North only. Don't add or suggest any other processor.
- Nothing live: no real charges, texts, emails or posts. North stays in test mode.
- No API keys or real customer data in the repo. Keys go in Vercel or Railway variables, which Jeff sets.
- Address and phone stay placeholders until the shop confirms them.
- Copy is short and plain. No emoji in the interface.
