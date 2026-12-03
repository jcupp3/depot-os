# Moving Card Depot 412 off Square

The plan for the day the shop stops ringing sales in Square and starts in Depot. Everything Depot needs comes over as three CSV files, brought in on **Close and staff, Bring records over**. Each file shows a preview with every row it can't read, and nothing is saved until the preview is clean and someone presses Import.

Nothing here charges a card, sends a message or touches a real account. Payments go through North only.

## What comes over, and what doesn't

| From Square | Into Depot | How it lands on the books |
| --- | --- | --- |
| Item library with price, unit cost and quantity | Items, each with an opening lot at cost | Inventory, against Opening balances. Never a supplier bill. |
| Customer list with store credit and email consent | Customers, store credit, consent with where it came from | Store credit owed, against Opening balances. Never a sale. |
| Gift card balances | Gift cards, each keeping its Square number | Gift cards owed, against Opening balances. Never a sale. |
| Sales history | Not imported yet (BACKLOG 55) | Square's own reports stay the record for sales before cutover. |
| Square card readers, Square Payments | Nothing. North replaces them. | |

The accountant sees one opening entry per file in the journal, and the books checks (Close and staff, Books) stay green: inventory matches stock at cost, store credit matches customer balances, gift cards match card balances.

## Two weeks before

1. Order North's card readers and get the North account approved. (Jeff and the shop.)
2. Put the shop's real address, phone and hours into Depot. They are placeholders until the shop confirms them.
3. Add every staff member with their own PIN and the right role (owner, manager, counter).
4. Do a practice run: export all three files from Square, import them into the staging site, and read the previews. Fix rows in the spreadsheet, not in Depot. Write down anything that took longer than five minutes.
5. In Square, fill in Unit Cost for every item that has stock. Depot refuses stock without a cost, so profit stays right.

## The night before

1. Count the singles and slabs cases. Fix quantities in Square so the export is right.
2. Export the item library from Square (Items, Export library). Import it as step 1.
3. Export customers from Square (Customers, Export customers). Import it as step 2.
4. Set the drawer float on Close the day.
5. Load the bank's checking balance as of tonight on Books, so deposits match from day one.

## Cutover morning, before the doors open

1. In Square, close the last day and print its summary. Keep it with the shop's records.
2. Turn off Square Online checkout so no web order can come in on Square.
3. Export gift card balances from Square (Gift cards, Export). Import it as step 3. Do this last, after the final Square sale, so no card is spent twice.
4. Check Books: the opening entries are there and every check is green except bank lines not loaded yet.
5. Ring one test sale on North's test mode, then void it. Print the receipt.
6. Put the Square readers away. Don't cancel the Square account yet.

## The first week

- Close each day in Depot. North's settlement report matches each day's card sales to the penny on Books.
- Any old gift card a customer brings in scans by its Square number. If one doesn't scan, look it up by number on Cards and holds, Gift cards, and check the Square export.
- Keep Square read-only for 30 days for lookups and refunds on pre-cutover sales. Refunds for those go back as store credit in Depot unless North can refund the original card.
- After 30 days, export Square's full sales history for the accountant, then cancel Square's paid add-ons.

## If something goes wrong

- A file won't import: the preview lists the row and the reason. Fix the spreadsheet and choose the file again.
- An import was wrong: the owner downloads a backup from History, and the developer restores the copy from before the import. Restoring is a database job, not a button yet.
- North is down: take cash only, or write the sale down and ring it when North is back. Don't turn Square back on, so the books stay in one place.

## What the shop still needs to send

- Square item library, customer list and gift card export (practice copies first). Send them outside the repo.
- The shop's address, phone and hours.
- North account details and the first settlement report, to replace the sample matching data.
