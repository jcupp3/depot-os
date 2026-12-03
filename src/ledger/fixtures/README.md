# Test fixtures

Made-up files in the shape of real exports, for tests only. Every name, buyer, order id and amount is invented.
Real exports from the shop never go in the repo: they are stripped of names, emails, phones and card digits first,
and only then turned into a fixture.

| File | Shape of | Notes |
| --- | --- | --- |
| `whatnot-orders.SAMPLE.csv` | Whatnot order export | Column names are a guess until the shop sends a real export (BACKLOG 57). One cancelled order, one order with two lines, a quoted title with a comma, a US-style date, CRLF line ends |
| `north-settlement.SAMPLE.csv` | North settlement report | Column names are a guess until North sends a real report (BACKLOG 54) |
