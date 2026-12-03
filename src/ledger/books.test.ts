import { describe, expect, it } from 'vitest';
import {
  balanceSheet, balanceSheetCsv, bankRows, buildBooks, booksChecks, closeMonth, importBankLines, journalCsv, parseBankCsv, profitAndLoss, reopenMonth,
  addExpense, sampleBankLines, setOpeningChecking, tagBankLine, trialBalance, northBatches, changedSinceClose, SAMPLE_OPENING_CHECKING_CENTS,
} from './books';
import { addCustomer, adjustCredit, payWithCredit } from './customers';
import { addProduct, createOrder, emptyLedger, orderTotal, receiveBatch, recordPayment, recordReturn } from './ledger';
import { sampleLedger } from './sample';
import { issueGiftCard, payOrder } from './storeMoney';
import { saveTax } from './tax';
import type { LedgerState } from './types';

// A small shop with numbers simple enough to check by hand.
const MON = '2026-11-02T15:00:00.000Z'; // Monday, 10am in Pittsburgh
const TUE = '2026-11-03T15:00:00.000Z';
const NOW = '2026-12-02T15:00:00.000Z';

function handShop() {
  let s = saveTax(emptyLedger(), { setUp: true }, MON);
  const a = addProduct(s, { sku: 'ETB', name: 'Elite Trainer Box', kind: 'sealed', shelfPriceCents: 5999, at: MON });
  s = receiveBatch(a.state, { productId: a.productId, qty: 5, unitCostCents: 4000, at: MON, supplier: 'Distributor', reference: 'INV-1' }).state;
  // Two boxes on North: 119.98 plus 7% tax = 128.38, North keeps 3.00.
  const o1 = createOrder(s, { channel: 'counter', at: MON, lines: [{ productId: a.productId, qty: 2 }] });
  s = recordPayment(o1.state, o1.orderId, { processor: 'test', transactionId: 't1', amountCents: orderTotal(o1.state.orders[o1.orderId]), tipCents: 0, feeCents: 300, at: MON });
  // One box for cash: 59.99 plus 4.20 tax = 64.19.
  const o2 = createOrder(s, { channel: 'counter', at: MON, lines: [{ productId: a.productId, qty: 1 }] });
  s = recordPayment(o2.state, o2.orderId, { processor: 'cash', transactionId: 'c1', amountCents: orderTotal(o2.state.orders[o2.orderId]), tipCents: 0, feeCents: 0, at: MON });
  return { s, pid: a.productId, north: o1.orderId, cash: o2.orderId };
}

const check = (s: LedgerState, now = NOW) => Object.fromEntries(booksChecks(s, buildBooks(s), now).map((c) => [c.id, c]));
const failing = (s: LedgerState, now = NOW) => booksChecks(s, buildBooks(s), now).filter((c) => !c.ok).map((c) => `${c.id}: books ${c.booksCents}, shop ${c.shopCents}`);

describe('books by hand', () => {
  it('turns two sales and a delivery into the P&L an accountant would write', () => {
    const { s } = handShop();
    expect(orderTotal(s.orders[handShop().north])).toBe(12838);
    const b = buildBooks(s);
    const p = profitAndLoss(b, '2026-11-01', '2026-11-30');
    expect(p.incomeCents).toBe(17997); // 3 x 59.99
    expect(p.cogsCents).toBe(12000); // 3 x 40.00, the recorded cost
    expect(p.grossCents).toBe(5997);
    expect(p.expenseCents).toBe(300); // North's fee
    expect(p.netCents).toBe(5697);
    const bs = balanceSheet(b, '2026-11-30');
    expect(bs).toBeDefined();
    const bal = new Map(trialBalance(b).rows.map((r) => [r.code, r.debit - r.credit]));
    expect(bal.get('1200')).toBe(8000); // 2 boxes left at 40.00
    expect(bal.get('2000')).toBe(-20000); // Distributor invoice INV-1 not paid yet
    expect(bal.get('2100')).toBe(-1260); // 8.40 + 4.20 tax collected
    expect(bal.get('1050')).toBe(12538); // North owes 128.38 less 3.00
    expect(bal.get('1000')).toBe(s.staff.floatCents + 6419);
    expect(failing(s)).toEqual([]);
  });

  it('matches the North deposit and the bill payment to the cent and leaves nothing open', () => {
    const { s: s0 } = handShop();
    const [batch] = northBatches(s0);
    expect(batch).toMatchObject({ date: '2026-11-02', expected: '2026-11-03', netCents: 12538 });
    let s = setOpeningChecking(s0, 500000);
    s = importBankLines(s, {
      at: NOW,
      file: 'pnc.csv',
      lines: [
        { date: '2026-11-03', description: 'NORTH MERCHANT DEP', amountCents: 12538 },
        { date: '2026-11-05', description: 'ACH DISTRIBUTOR INV-1', amountCents: -20000 },
      ],
    }).state;
    const b = buildBooks(s);
    expect(Object.keys(b.northMatches)).toHaveLength(1);
    expect(Object.keys(b.billMatches)).toHaveLength(1);
    const c = check(s);
    expect(c.north.booksCents).toBe(0);
    expect(c.bank.booksCents).toBe(500000 + 12538 - 20000);
    expect(failing(s)).toEqual([]);
  });

  it('does not match a deposit that is off by one cent, and says so', () => {
    const { s: s0 } = handShop();
    const s = importBankLines(s0, { at: NOW, lines: [{ date: '2026-11-03', description: 'NORTH MERCHANT DEP', amountCents: 12537 }] }).state;
    const b = buildBooks(s);
    expect(b.northMatches).toEqual({});
    const c = check(s);
    expect(c.sorted.ok).toBe(false);
    expect(c.north.booksCents).toBe(12538); // still on the way
    expect(bankRows(s, b).filter((r) => !r.booked)).toHaveLength(1);
  });

  it('books a rent payment once it is sorted, and remembers the payee', () => {
    const { s: s0 } = handShop();
    let s = importBankLines(s0, { at: NOW, lines: [{ date: '2026-11-01', description: 'ONLINE PMT LANDLORD LLC 1101', amountCents: -180000 }] }).state;
    const id = s.books!.bank[0].id;
    s = tagBankLine(s, { id, kind: 'expense', account: '6100', remember: true, at: NOW });
    expect(profitAndLoss(buildBooks(s), '2026-11-01', '2026-11-30').expenseCents).toBe(300 + 180000);
    expect(failing(s)).toEqual([]);
    s = importBankLines(s, { at: NOW, lines: [{ date: '2026-12-01', description: 'ONLINE PMT LANDLORD LLC 1201', amountCents: -180000 }] }).state;
    const next = bankRows(s, buildBooks(s)).find((r) => r.line.date === '2026-12-01')!;
    expect(next.suggest).toMatchObject({ kind: 'expense', account: '6100' });
  });

  it('keeps the books tied out through returns, gift cards and store credit', () => {
    const { s: s0, pid, cash } = handShop();
    let s = recordReturn(s0, { orderId: cash, at: TUE, lines: [{ productId: pid, qty: 1 }] }).state;
    const g = issueGiftCard(s, { amountCents: 2500, soldVia: 'cash', at: TUE });
    s = g.state;
    const c = addCustomer(s, { name: 'Marcus T.', at: TUE });
    s = adjustCredit(c.state, c.customerId, 1500, TUE, 'added by staff');
    const o = createOrder(s, { channel: 'counter', at: TUE, lines: [{ productId: pid, qty: 1 }] });
    s = payOrder(o.state, { orderId: o.orderId, gift: { code: g.code, cents: 2500 }, rest: { processor: 'test', transactionId: 't2', feeCents: 100 }, at: TUE });
    expect(failing(s)).toEqual([]);
    const o2 = createOrder(s, { channel: 'counter', at: TUE, lines: [{ productId: pid, qty: 1 }] });
    s = adjustCredit(o2.state, c.customerId, 6419 - 1500, TUE, 'added by staff');
    s = payWithCredit(s, o2.orderId, c.customerId, TUE);
    expect(s.customers[c.customerId].creditCents).toBe(0);
    expect(failing(s)).toEqual([]);
    // Credit staff gave away is an expense, not a sale.
    const p = profitAndLoss(buildBooks(s), '2026-11-01', '2026-11-30');
    expect(p.expenses.find((r) => r.code === '6490')?.cents).toBe(6419);
  });
});

describe('the sample shop', () => {
  it('ties out every check once the sample bank file is loaded and sorted', () => {
    let s = sampleLedger();
    s = importBankLines(s, { lines: sampleBankLines(s, NOW), at: NOW, sample: true, file: 'sample' }).state;
    expect(s.books!.openingCheckingCents).toBe(SAMPLE_OPENING_CHECKING_CENTS);
    for (const r of bankRows(s, buildBooks(s))) if (!r.booked) s = tagBankLine(s, { id: r.line.id, kind: 'expense', account: r.suggest?.account ?? '6990', at: NOW });
    expect(failing(s)).toEqual([]);
    expect(buildBooks(s).issues).toEqual([]);
    const tb = trialBalance(buildBooks(s));
    expect(tb.debit).toBe(tb.credit);
  });

  it('marks sample bank lines as sample', () => {
    const s = sampleLedger();
    for (const l of sampleBankLines(s, NOW)) expect(l.description.startsWith('SAMPLE')).toBe(true);
  });
});

describe('accountant files', () => {
  it('writes a journal QuickBooks can import, with every entry balanced', () => {
    const { s } = handShop();
    for (const mode of ['daily', 'detail'] as const) {
      const { csv, entries } = journalCsv(buildBooks(s), '2026-11-01', '2026-11-30', mode);
      expect(entries).toBeGreaterThan(0);
      const rows = csv.trim().split('\n').slice(1).map((r) => r.split(','));
      const byNo = new Map<string, number>();
      for (const r of rows) byNo.set(r[0], (byNo.get(r[0]) ?? 0) + Math.round(Number(r[3] || 0) * 100) - Math.round(Number(r[4] || 0) * 100));
      for (const v of byNo.values()) expect(v).toBe(0);
      expect(csv.split('\n')[0]).toBe('Journal No,Journal Date,Account,Debits,Credits,Description');
      expect(rows[0][1]).toBe('11/02/2026');
    }
  });
});

describe('bank files', () => {
  it('reads a signed Amount column, a quoted description and M/D/YYYY dates', () => {
    const r = parseBankCsv('Details,Posting Date,Description,Amount,Type,Balance\nCREDIT,11/03/2026,"NORTH, DEP 1103",125.38,ACH_CREDIT,\nDEBIT,11/05/2026,ACH DISTRIBUTOR,-200.00,ACH_DEBIT,\n');
    expect(r.lines).toEqual([
      { date: '2026-11-03', description: 'NORTH, DEP 1103', amountCents: 12538 },
      { date: '2026-11-05', description: 'ACH DISTRIBUTOR', amountCents: -20000 },
    ]);
  });

  it('reads money in and money out columns, dollar signs and thousands', () => {
    const r = parseBankCsv('Date,Description,Withdrawals,Deposits,Balance\n2026-11-01,RENT,"$1,800.00",,\n2026-11-03,NORTH DEP,,$125.38,\n2026-11-04,OPENING,,,\n');
    expect(r.lines.map((l) => l.amountCents)).toEqual([-180000, 12538]);
    expect(r.skipped).toBe(1);
  });

  it('reads negatives in parentheses', () => {
    expect(parseBankCsv('Date,Memo,Amount\n11/1/26,FEE,(12.50)\n').lines[0]).toEqual({ date: '2026-11-01', description: 'FEE', amountCents: -1250 });
  });

  it('skips a file loaded twice but keeps two real lines that look the same', () => {
    const { s: s0 } = handShop();
    const lines = [
      { date: '2026-11-03', description: 'CASH DEPOSIT', amountCents: 500 },
      { date: '2026-11-03', description: 'CASH DEPOSIT', amountCents: 500 },
    ];
    const a = importBankLines(s0, { lines, at: NOW });
    expect(a.added).toBe(2);
    const b = importBankLines(a.state, { lines, at: NOW });
    expect(b).toMatchObject({ added: 0, duplicates: 2 });
  });
});

describe('closing a month', () => {
  it('needs every bank line sorted, then locks bills in that month', () => {
    const { s: s0 } = handShop();
    let s = importBankLines(s0, { at: NOW, lines: [{ date: '2026-11-10', description: 'ULINE', amountCents: -8640 }] }).state;
    expect(() => closeMonth(s, '2026-11', NOW)).toThrow(/Sort the 1 open bank line/);
    s = tagBankLine(s, { id: s.books!.bank[0].id, kind: 'expense', account: '6120', at: NOW });
    expect(() => closeMonth(s, '2026-12', NOW)).toThrow(/once it has ended/);
    s = closeMonth(s, '2026-11', NOW);
    expect(() => addExpense(s, { date: '2026-11-20', vendor: 'Staples', account: '6120', amountCents: 1000, paidFrom: 'cash', at: NOW })).toThrow();
    expect(changedSinceClose(s, buildBooks(s))).toEqual([]);
    s = reopenMonth(s, '2026-11');
    s = addExpense(s, { date: '2026-11-20', vendor: 'Staples', account: '6120', amountCents: 1000, paidFrom: 'cash', at: NOW });
    expect(profitAndLoss(buildBooks(s), '2026-11-01', '2026-11-30').expenseCents).toBe(300 + 8640 + 1000);
  });
});

describe('replacing the sample bank file', () => {
  it('drops the sample lines and balance when the real file comes in', () => {
    let s = sampleLedger();
    s = importBankLines(s, { lines: sampleBankLines(s, NOW), at: NOW, sample: true, file: 'sample' }).state;
    s = importBankLines(s, { lines: [{ date: '2026-12-01', description: 'NORTH DEP', amountCents: 100 }], at: NOW, file: 'pnc.csv' }).state;
    expect(s.books!.bank.map((l) => l.file)).toEqual(['pnc.csv']);
    expect(s.books!).toMatchObject({ sample: false, openingCheckingCents: 0 });
  });
});

describe('balance sheet file for the accountant', () => {
  it('lists what the sample shop owns and owes, and assets equal liabilities plus equity', () => {
    const s = sampleLedger();
    const today = new Date().toISOString().slice(0, 10);
    const b = balanceSheet(buildBooks(s), today);
    expect(b.assetCents).toBe(b.liabilityCents + b.equityCents);
    const csv = balanceSheetCsv(b).trim().split('\n');
    expect(csv[0]).toBe(`Section,Account,Amount as of ${today}`);
    const amount = (label: string) => csv.find((l) => l.includes(label))!.split(',').pop();
    expect(amount('Total assets')).toBe(amount('Liabilities and equity'));
    expect(csv.some((l) => l.startsWith('Assets,1200 '))).toBe(true);
  });
});
