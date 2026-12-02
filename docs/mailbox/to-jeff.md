# Mailbox: to Jeff

Things only Jeff can do or decide. Newest at the top. Each one says what his answer unlocks.

### 2026-12-02 19:10 · from Claude · Make the repo private
Status: open
Body: depot-os is public right now, so anyone can read the code and the pitch notes. On GitHub: the repo, Settings, scroll to the bottom (Danger Zone), Change visibility, Make private. Vercel keeps deploying it after the change. Unlocks: the code and plan stay between you, the shop and the agents.

### 2026-12-02 19:10 · from Claude · Put the demo on Vercel
Status: open
Body: On Vercel, tap Import next to depot-os. Leave the settings as Vercel fills them in (Vite, build `npm run build`, output `dist`; the repo's vercel.json sets these too) and tap Deploy. When it's done, the address it shows is the live demo, and every change merged to main redeploys it. Vercel's free Hobby plan is for non-commercial use; for a client project their terms call for Pro, $20 a month. Unlocks: a real web address to send the shop.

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

### 2026-12-02 · from Claude (setup) · Connect Railway so the demo has a real address
Status: won't do (the demo is going on Vercel instead; Railway comes back later for the server and database)
Body: Sign in at railway.com with GitHub, New Project, Deploy from GitHub repo, pick depot-os.

### 2026-12-02 · from Claude (setup) · Card Depot details we'll need
Status: open
Body: From the shop when they're ready: membership price and perks, hours, address, phone, logo, an export of their current stock and costs, and their buy rates. Each one replaces sample data in the demo.
