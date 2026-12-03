# Mailbox: to Jeff

Things only Jeff can do or decide. Newest at the top. Each one says what his answer unlocks.

### 2026-12-03 · from Claude · Turn on the real database and staff PINs
Status: open
Body: Depot is ready to run on a real database: shared data across the counter, back office and phone, staff PIN sign-in, a full history of who changed what, and daily backups. On railway.com, open Depot OS Staging, press Create (or + New), Database, Add PostgreSQL. Then open the depot-os service, Variables, and add `DATABASE_URL` with the value `${{Postgres.DATABASE_URL}}`, and `SEED` set to `sample` for the demo (use `empty` only when the shop goes live). Railway redeploys on its own. For real PINs instead of the demo ones, open the depot-os service's shell and run `STAFF_PIN=1234 node dist-server/cli.js add-staff "Your name" owner` with your own 4 to 8 digits. If adding a database would cost money on your Railway plan, stop and tell me first. Unlocks: everything above working on the staging site, and the timed workflow runs on real shared data.

### 2026-12-02 · from Claude · CI didn't start on PRs 2 and 3
Status: won't do (not needed: CI ran about 10 minutes late and all three PRs are green, including the database and browser tests)
Body: GitHub didn't run the checks on https://github.com/jcupp3/depot-os/pull/2 and https://github.com/jcupp3/depot-os/pull/3, likely because they change the CI file itself. On GitHub, check repo Settings, Actions, General: allow all actions, and under "Workflow permissions" allow read and write. If a PR shows "Approve and run workflows", click it. Unlocks: the real green check on the server and browser-test PRs before they merge.

### 2026-12-02 19:10 · from Claude · Make the repo private
Status: open
Body: depot-os is public right now, so anyone can read the code and the pitch notes. On GitHub: the repo, Settings, scroll to the bottom (Danger Zone), Change visibility, Make private. Railway keeps deploying it after the change. Unlocks: the code and plan stay between you, the shop and the agents.

### 2026-12-02 19:10 · from Claude · Put depot-os in the "Depot OS Staging" Railway project
Status: open
Body: Codex made the project, but it has no services yet, so nothing is running. Open Depot OS Staging on railway.com, tap Create (or + New), GitHub Repo, pick depot-os. If depot-os isn't in the list, tap Configure GitHub App and give Railway access to it. Leave the settings alone (the repo's railway.json sets the build, start and health check). When it's built, open the service, Settings, Networking, Generate Domain. That address is the live demo, and every change merged to main redeploys it. Unlocks: a real web address to send the shop, and every agent's work showing up there after merge.

### 2026-12-02 · from Claude · Square sales export (the proof the history imports right)
Status: open
Body: In Square Dashboard, Reports, Sales Summary, pick the last 12 months, Export (CSV). Also Transactions, same dates, Export, and Items sales, Export. Send all three files to me outside the repo (email or a shared folder), not in GitHub. I remove names, emails, phones and card digits before anything becomes a test. Unlocks: BACKLOG 55, proving imported history gives the same totals Square showed.

### 2026-12-02 · from Claude · Square item list and stock counts
Status: open
Body: In Square Dashboard, Items, Actions, Export library (CSV), and Inventory, Export stock counts. Same rule: send outside the repo. Unlocks: BACKLOG 56, loading the shop's real items, costs and stock.

### 2026-12-02 · from Claude · Whatnot order exports
Status: open
Body: From the Whatnot seller hub, export orders for two or three recent shows (CSV), plus the payout statement for those shows. Unlocks: BACKLOG 57, settling a show from Whatnot's own file.

### 2026-12-02 · from Claude · North settlement report and sandbox access
Status: open
Body: Two things from North once the account exists. (1) A sample settlement or deposit report for any day (CSV or PDF), even from their sandbox. (2) Sandbox API access: the developer docs link and sandbox keys. Put the keys in Railway variables (NORTH_ENV=sandbox plus whatever North names them), never in chat or GitHub. Unlocks: BACKLOG 54, end of day matched to North to the penny; and the real North adapter (ADR-0007).

### 2026-12-02 · from Claude · Add Postgres to the Railway project
Status: open
Body: Once the demo is on Railway: in the project, New, Database, PostgreSQL. Then on the app service, Variables, add DATABASE_URL as a reference to the database's DATABASE_URL, and SEED=sample. Railway runs the migrations itself on each deploy. Unlocks: the server API and staff sign-in running for real. Cost is inside the $20 Railway plan at this size.

### 2026-12-02 · from Claude · GitHub branch protection on main
Status: open
Body: GitHub repo, Settings, Branches, Add rule for main: require a pull request, require status checks "check" and "db" to pass. Optional but recommended. Unlocks: CI as a hard gate, so nothing broken reaches the live demo.

### 2026-12-02 · from Claude (setup) · Card Depot details we'll need
Status: open
Body: From the shop when they're ready: membership price and perks, hours, address, phone, logo, an export of their current stock and costs, and their buy rates. Each one replaces sample data in the demo.
