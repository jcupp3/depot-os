// The books: what the month made, the bank lines to sort, bills paid outside the bank, and files for the accountant.
import { NorthReportPanel } from './NorthReport';
import { useState } from 'react';
import {
  BANK_KIND_NAME, EXPENSE_CATEGORIES, accountName, addExpense, balanceSheet, balanceSheetCsv, bankRows, booksChecks, booksOf, buildBooks, can, changedSinceClose, chartCsv, closeMonth,
  guarded, importBankLines, journalCsv, lastClosedMonth, monthLabel, parseBankCsv, pnlCsv, profitAndLoss, removeExpense, reopenMonth, sampleBankLines,
  setOpeningChecking, shopDate, tagBankLine, trialBalance, trialBalanceCsv, untagBankLine,
} from '../ledger';
import type { BankKind, BankRow, LedgerState } from '../ledger';
import { useSharedLedger } from '../shared';
import { Pill, ViewProps, money, now } from '../ui';
import './books.css';

const KINDS = Object.keys(BANK_KIND_NAME) as BankKind[];
const BANK_PAGE_SIZE = 60;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const toCents = (v: string) => Math.round(Number(v.replace(/[$,\s]/g, '')) * 100);
const shiftMonth = (month: string, by: number) => {
  const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export function BooksDesk(props: ViewProps) {
  if (can(props.s, 'keep_books')) return <BooksMonth {...props} />;
  return (
    <section className="panel stack">
      <h2>Books</h2>
      <p>Sign in as the owner to view the books and accountant files.</p>
    </section>
  );
}

function BooksMonth({ s, run }: ViewProps) {
  const today = shopDate(now());
  const [month, setMonth] = useState(today.slice(0, 7));
  const books = buildBooks(s);
  const b = booksOf(s);
  const from = `${month}-01`;
  const to = `${month}-31`;
  const p = profitAndLoss(books, from, to);
  const checks = booksChecks(s, books, now());
  const bad = checks.filter((c) => !c.ok);
  const rows = bankRows(s, books);
  const open = rows.filter((r) => !r.booked);
  const g = (f: (x: LedgerState) => LedgerState, msg: string) => run(guarded('keep_books', f), msg);
  const prev = shiftMonth(today.slice(0, 7), -1);
  const closed = lastClosedMonth(b);
  const moved = changedSinceClose(s, books);
  const file = month.replace('-', '');

  return (
    <>
      <div className="spread">
        <h2>Books for {monthLabel(month)}</h2>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn small" onClick={() => setMonth(shiftMonth(month, -1))}>
            Earlier
          </button>
          <button className="btn small" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>
            Later
          </button>
        </div>
      </div>
      <div className="kpis">
        <div className="kpi">
          <span className="muted small">Sales</span>
          <span className="v">{money(p.incomeCents)}</span>
          <span className="small muted">after returns, before tax</span>
        </div>
        <div className="kpi">
          <span className="muted small">Cost of what sold</span>
          <span className="v">{money(p.cogsCents)}</span>
          <span className="small muted">from what each item cost</span>
        </div>
        <div className="kpi">
          <span className="muted small">Kept after cost</span>
          <span className="v">{money(p.grossCents)}</span>
          <span className="small muted">{p.incomeCents ? `${Math.round((p.grossCents / p.incomeCents) * 100)}% of sales` : 'no sales yet'}</span>
        </div>
        <div className="kpi">
          <span className="muted small">Profit after bills</span>
          <span className="v">{money(p.netCents)}</span>
          <span className="small muted">{money(p.expenseCents)} in bills and fees</span>
        </div>
      </div>

      <section className="panel stack" style={{ gap: 8 }}>
        <div className="spread">
          <h2>Checks</h2>
          {bad.length ? <Pill tone="bad">{bad.length} to fix</Pill> : <Pill tone="good">Books tie out</Pill>}
        </div>
        <p className="small muted">Each check compares the books with the shop's own records. Review any differences before exporting.</p>
        <ul className="stack" style={{ gap: 4, margin: 0, paddingLeft: 18 }}>
          {checks.map((c) => (
            <li key={c.id} className="small">
              {c.ok ? 'OK' : 'Off'}: {c.label}
              {!c.ok && (
                <>
                  {' '}
                  (books {money(c.booksCents)}, shop {money(c.shopCents)}). {c.fix}
                </>
              )}
            </li>
          ))}
        </ul>
        {books.issues.length > 0 && <p className="small" style={{ color: 'var(--bad)' }}>{books.issues.join(' ')}</p>}
      </section>

      <BankPanel s={s} rows={rows} open={open} g={g} />

      <NorthReportPanel s={s} run={run} />

      <section className="panel stack" style={{ gap: 8 }}>
        <h2>Profit and loss, {monthLabel(month)}</h2>
        <div className="table-wrap">
          <table className="books-pnl">
            <tbody>
              {p.income.map((r) => (
                <tr key={r.code}>
                  <td>{r.name}</td>
                  <td>{money(r.cents)}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <b>Total sales</b>
                </td>
                <td>
                  <b>{money(p.incomeCents)}</b>
                </td>
              </tr>
              {p.cogs.map((r) => (
                <tr key={r.code}>
                  <td>{r.name}</td>
                  <td>−{money(r.cents)}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <b>Kept after cost</b>
                </td>
                <td>
                  <b>{money(p.grossCents)}</b>
                </td>
              </tr>
              {p.expenses.map((r) => (
                <tr key={r.code}>
                  <td>{r.name}</td>
                  <td>−{money(r.cents)}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <b>Profit</b>
                </td>
                <td>
                  <b>{money(p.netCents)}</b>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <BillForm s={s} month={month} g={g} />

      <section className="panel stack" style={{ gap: 8 }}>
        <h2>For the accountant</h2>
        <p className="small muted">The journal opens in QuickBooks Online under Settings, Import data, Journal entries. One line per account per day.</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => download(`depot-journal-${file}.csv`, journalCsv(books, from, to, 'daily').csv)}>
            Journal, {monthLabel(month)}
          </button>
          <button className="btn" onClick={() => download(`depot-journal-detail-${file}.csv`, journalCsv(books, from, to, 'detail').csv)}>
            Every entry
          </button>
          <button className="btn" onClick={() => download(`depot-pnl-${file}.csv`, pnlCsv(p))}>
            Profit and loss
          </button>
          <button className="btn" onClick={() => download(`depot-trial-balance-${file}.csv`, trialBalanceCsv(trialBalance(books, to)))}>
            Trial balance
          </button>
          <button className="btn" onClick={() => download(`depot-balance-sheet-${to}.csv`, balanceSheetCsv(balanceSheet(books, to)))}>
            Balance sheet
          </button>
          <button className="btn" onClick={() => download('depot-chart-of-accounts.csv', chartCsv())}>
            Chart of accounts
          </button>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {closed !== prev && (
            <button className="btn primary" onClick={() => g((x) => closeMonth(x, prev, now()), `${monthLabel(prev)} closed`)}>
              Close {monthLabel(prev)}
            </button>
          )}
          {closed && (
            <>
              <span className="small muted">Closed through {monthLabel(closed)}.</span>
              <button className="btn small" onClick={() => g((x) => reopenMonth(x, closed), `${monthLabel(closed)} reopened`)}>
                Reopen {monthLabel(closed)}
              </button>
            </>
          )}
        </div>
        {moved.map((m) => (
          <p key={m.month} className="small" style={{ color: 'var(--bad)' }}>
            {monthLabel(m.month)} changed after it was closed: profit was {money(m.wasCents)}, now {money(m.nowCents)}. Tell the accountant.
          </p>
        ))}
      </section>
    </>
  );
}

function BankPanel({ s, rows, open, g }: { s: LedgerState; rows: BankRow[]; open: BankRow[]; g: (f: (x: LedgerState) => LedgerState, msg: string) => boolean }) {
  const shared = useSharedLedger();
  const b = booksOf(s);
  const [showAll, setShowAll] = useState(false);
  const [limit, setLimit] = useState(BANK_PAGE_SIZE);
  const [opening, setOpening] = useState('');
  const [err, setErr] = useState('');
  const [importSummary, setImportSummary] = useState('');
  const load = async (f: File) => {
    setErr('');
    setImportSummary('');
    try {
      const parsed = parseBankCsv(await f.text());
      if (!parsed.lines.length) {
        setErr(`No bank lines to import. Rows skipped: ${parsed.skipped}.`);
        return;
      }
      let summary = '';
      const accepted = g((x) => {
        const result = importBankLines(x, { lines: parsed.lines, file: f.name, at: now() });
        summary = shared
          ? `${f.name} · File preview · Valid rows ${parsed.lines.length} · Skipped ${parsed.skipped}`
          : `${f.name} · Added ${result.added} · Already imported ${result.duplicates} · Skipped ${parsed.skipped}`;
        return result.state;
      }, '');
      if (accepted) setImportSummary(summary);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const shown = showAll ? rows : open;
  return (
    <section className="panel stack" style={{ gap: 8 }}>
      <div className="spread">
        <h2>Bank lines</h2>
        {open.length ? <Pill tone="warn">{open.length} to sort</Pill> : rows.length ? <Pill tone="good">All sorted</Pill> : <Pill>None yet</Pill>}
      </div>
      {b.sample && <p className="small muted">Sample bank lines. Load the shop's real bank file to replace them.</p>}
      <p className="small muted">Download the checking account's activity as CSV from the bank's website and load it here. North deposits and supplier payments that match to the cent sort themselves.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="btn books-file-picker">
          Load bank file
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void load(f);
              e.target.value = '';
            }}
          />
        </label>
        {!shared && !rows.length && (
          <button className="btn" onClick={() => g((x) => importBankLines(x, { lines: sampleBankLines(x, now()), file: 'sample', at: now(), sample: true }).state, 'Sample bank lines loaded')}>
            Load sample bank file
          </button>
        )}
        <span className="small muted">Checking on the first day: {money(b.openingCheckingCents)}</span>
        <input aria-label="Opening balance" inputMode="decimal" placeholder="Set it" style={{ maxWidth: 110 }} value={opening} onChange={(e) => setOpening(e.target.value)} />
        <button
          className="btn small"
          disabled={!opening}
          onClick={() => {
            if (g((x) => setOpeningChecking(x, toCents(opening)), 'Opening balance saved')) setOpening('');
          }}
        >
          Save
        </button>
      </div>
      {err && <p className="small" role="alert" style={{ color: 'var(--bad)' }}>{err}</p>}
      {importSummary && <p className="small books-import-summary" role="status">{importSummary}</p>}
      {shown.length > 0 && (
        <div className="table-wrap">
          <table className="books-bank-table" aria-label="Bank lines">
            <thead>
              <tr>
                <th>Date</th>
                <th>Bank says</th>
                <th>Amount</th>
                <th>What it is</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((r) => (
                <BankLineRow key={r.line.id} r={r} g={g} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {shown.length > limit && (
        <button className="btn small" onClick={() => setLimit(limit + BANK_PAGE_SIZE)}>
          Show more bank lines ({limit} of {shown.length} shown)
        </button>
      )}
      {rows.length > open.length && (
        <button className="btn small" onClick={() => { setShowAll(!showAll); setLimit(BANK_PAGE_SIZE); }}>
          {showAll ? 'Show only lines to sort' : `Show sorted lines too (${rows.length - open.length})`}
        </button>
      )}
    </section>
  );
}

function BankLineRow({ r, g }: { r: BankRow; g: (f: (x: LedgerState) => LedgerState, msg: string) => boolean }) {
  const money_in = r.line.amountCents > 0;
  const guess: BankKind = r.suggest?.kind ?? (money_in ? 'north' : 'expense');
  const [kind, setKind] = useState<BankKind>(guess);
  const [account, setAccount] = useState(r.suggest?.account ?? '6990');
  if (r.booked)
    return (
      <tr>
        <td>{r.line.date}</td>
        <td>{r.line.description}</td>
        <td>{money(r.line.amountCents)}</td>
        <td>
          {r.booked.detail} {r.booked.how === 'auto' ? <Pill tone="good">Matched</Pill> : null}
          {r.booked.how === 'staff' && (
            <button className="btn small" onClick={() => g((x) => untagBankLine(x, r.line.id), 'Line reopened')}>
              Change
            </button>
          )}
        </td>
      </tr>
    );
  return (
    <tr>
      <td>{r.line.date}</td>
      <td>{r.line.description}</td>
      <td>{money(r.line.amountCents)}</td>
      <td>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <select aria-label="What it is" value={kind} onChange={(e) => setKind(e.target.value as BankKind)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {BANK_KIND_NAME[k]}
              </option>
            ))}
          </select>
          {kind === 'expense' && (
            <select aria-label="Category" value={account} onChange={(e) => setAccount(e.target.value)}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {accountName(c)}
                </option>
              ))}
            </select>
          )}
          <button className="btn small primary" onClick={() => g((x) => tagBankLine(x, { id: r.line.id, kind, account: kind === 'expense' ? account : undefined, remember: true, at: now() }), 'Sorted')}>
            {r.suggest ? 'Yes' : 'Save'}
          </button>
        </div>
      </td>
    </tr>
  );
}

function BillForm({ s, month, g }: { s: LedgerState; month: string; g: (f: (x: LedgerState) => LedgerState, msg: string) => boolean }) {
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState(EXPENSE_CATEGORIES[0]);
  const [paidFrom, setPaidFrom] = useState<'cash' | 'owner'>('cash');
  const [date, setDate] = useState(shopDate(now()));
  const list = booksOf(s).expenses.filter((x) => x.date.startsWith(month));
  return (
    <section className="panel stack" style={{ gap: 8 }}>
      <h2>Bills paid outside the bank</h2>
      <p className="small muted">Paid from the drawer or out of the owner's pocket. Bills paid from checking come in with the bank file.</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <input aria-label="Paid to" placeholder="Paid to" value={vendor} onChange={(e) => setVendor(e.target.value)} />
        <input aria-label="Amount" inputMode="decimal" placeholder="Amount" style={{ maxWidth: 100 }} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <select aria-label="Category" value={account} onChange={(e) => setAccount(e.target.value)}>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {accountName(c)}
            </option>
          ))}
        </select>
        <select aria-label="Paid from" value={paidFrom} onChange={(e) => setPaidFrom(e.target.value as 'cash' | 'owner')}>
          <option value="cash">The drawer</option>
          <option value="owner">The owner</option>
        </select>
        <input aria-label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button
          className="btn primary"
          onClick={() => {
            if (g((x) => addExpense(x, { date, vendor, account, amountCents: toCents(amount), paidFrom, at: now() }), 'Bill added')) {
              setVendor('');
              setAmount('');
            }
          }}
        >
          Add bill
        </button>
      </div>
      {list.map((x) => (
        <div key={x.id} className="spread small">
          <span>
            {x.date} {x.vendor}, {accountName(x.account)}, {x.paidFrom === 'cash' ? 'from the drawer' : 'by the owner'}
          </span>
          <span className="row" style={{ gap: 6 }}>
            {money(x.amountCents)}
            <button className="btn small" onClick={() => g((y) => removeExpense(y, x.id), 'Bill removed')}>
              Remove
            </button>
          </span>
        </div>
      ))}
    </section>
  );
}
