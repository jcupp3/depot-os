# ADR-0011: History, backups and receipts

Status: accepted, 2026-12-03

## Context
Software a shop trusts with its money has to answer three questions without a developer: who changed this, can we get the books back if something breaks, and can the customer have a receipt. The command journal (ADR-0006) already holds every saved change with the staff member's id, and `ledger_log` holds the plain-English lines each change wrote. The snapshot keeps only the latest 500 lines, so it can't be the history.

## Decision
- **History** reads the journal, never the snapshot: `LedgerStore.history({ limit, before })`, newest first, joined with that version's log lines. `GET /api/audit` pages by version (`next` is the oldest version on the page). Owner or manager only. The journal has no update or delete path, so the history can't be edited from the app.
- **Backups** are whole-ledger copies in a `backups` table (migration 0002). The server checks at start and hourly and takes one when the newest is 23 hours old, keeping 30. The owner can take one by hand and download any as a `LedgerFile` (`{ app, kind, takenAt, version, state }`, PIN hashes removed). These are the shop's own copies on top of the database host's backups; restoring is a database job (load the file's `state` as a new genesis on an empty database), not a button, so nobody restores over live sales by accident.
- **Receipts** are pure: `receiptFor(state, orderId, shop)` and `receiptText(receipt)` in the ledger, 40 columns for an 80mm printer. Printing opens a small window with only the receipt. Email opens the staff member's own email app with the receipt filled in, so Depot sends nothing and needs no email service. Unpaid, cancelled and test orders print a warning line first.

## Consequences
- The history is complete only on the server. The demo shows the browser's log and says so.
- Backups grow by one ledger copy a day, about the size of `/api/state`; 30 are kept.
- When an email service is connected (BACKLOG, needs Jeff's yes), the same `receiptText` becomes the email body.
