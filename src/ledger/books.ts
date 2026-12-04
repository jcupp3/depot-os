// The shop's books: a double-entry journal built from what already happened in the ledger.
// Every sale, payment, refund, delivery, buy, gift card, layaway, consignment and grading result
// becomes a journal entry with equal debits and credits. Bank lines the shop imports are matched
// to North deposits and supplier bills by themselves; anything else gets a category in one tap.
// Cost of goods comes from each unit's recorded batch cost, never an estimate.
// Accounts follow common QuickBooks names so an accountant can map them. The accountant confirms
// the chart, the tax treatment and the start balances before the books are relied on.
import { orderSubtotal } from './ledger';
import { cardCost } from './grading';
import { inventoryValue } from './reports';
import { taxReport } from './tax';
import { shopDate } from './stages';
import { LedgerError, OPENING_STOCK_REF } from './types';
import type { LedgerState, Payment } from './types';
import { clone } from './clone';

// ---------------------------------------------------------------- chart of accounts

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'cogs' | 'expense';
export interface Account {
  code: string;
  name: string;
  type: AccountType;
  /** A plain line on what lands here, for staff and the accountant. */
  hint?: string;
}

export const ACCOUNTS: Account[] = [
  { code: '1000', name: 'Cash drawer', type: 'asset' },
  { code: '1010', name: 'Business checking', type: 'asset' },
  { code: '1050', name: 'North deposits on the way', type: 'asset', hint: 'Card sales not in the bank yet' },
  { code: '1060', name: 'Whatnot payouts on the way', type: 'asset' },
  { code: '1200', name: 'Inventory', type: 'asset', hint: 'Stock on hand at what it cost' },
  { code: '1210', name: 'Cards out for grading', type: 'asset' },
  { code: '1250', name: 'Case splits', type: 'asset', hint: 'Should always be zero' },
  { code: '1999', name: 'Bank lines not sorted yet', type: 'asset', hint: 'Should be zero once every bank line is sorted' },
  { code: '2000', name: 'Bills to pay', type: 'liability', hint: 'Distributor invoices and grading fees' },
  { code: '2100', name: 'Sales tax to pay', type: 'liability' },
  { code: '2200', name: 'Store credit owed', type: 'liability' },
  { code: '2210', name: 'Gift cards owed', type: 'liability' },
  { code: '2220', name: 'Layaway deposits', type: 'liability' },
  { code: '2230', name: 'Owed to consignors', type: 'liability' },
  { code: '2300', name: 'Tips owed to staff', type: 'liability' },
  { code: '3000', name: 'Owner investment', type: 'equity' },
  { code: '3100', name: 'Owner draws', type: 'equity' },
  { code: '3900', name: 'Opening balances', type: 'equity' },
  { code: '4000', name: 'Sales', type: 'income' },
  { code: '4010', name: 'Shipping charged', type: 'income' },
  { code: '4080', name: 'Layaway cancel fees', type: 'income' },
  { code: '4090', name: 'Other income', type: 'income' },
  { code: '4900', name: 'Returns and refunds', type: 'income', hint: 'Takes away from sales' },
  { code: '5000', name: 'Cost of goods sold', type: 'cogs' },
  { code: '5010', name: 'Consignor share of sales', type: 'cogs' },
  { code: '5020', name: 'Inventory shrink', type: 'cogs', hint: 'Damaged, missing or found in a count' },
  { code: '5030', name: 'Grading with no grade', type: 'cogs' },
  { code: '6000', name: 'Card processing fees', type: 'expense' },
  { code: '6010', name: 'Marketplace fees', type: 'expense' },
  { code: '6020', name: 'Shipping and postage', type: 'expense' },
  { code: '6100', name: 'Rent', type: 'expense' },
  { code: '6110', name: 'Software and apps', type: 'expense' },
  { code: '6120', name: 'Store supplies', type: 'expense' },
  { code: '6130', name: 'Payroll', type: 'expense' },
  { code: '6140', name: 'Utilities', type: 'expense' },
  { code: '6150', name: 'Advertising', type: 'expense' },
  { code: '6160', name: 'Bank fees', type: 'expense' },
  { code: '6170', name: 'Insurance', type: 'expense' },
  { code: '6180', name: 'Accounting and legal', type: 'expense' },
  { code: '6190', name: 'Events and card shows', type: 'expense' },
  { code: '6400', name: 'Event prizes in store credit', type: 'expense' },
  { code: '6410', name: 'Loyalty rewards', type: 'expense' },
  { code: '6420', name: 'Promo gift cards', type: 'expense' },
  { code: '6490', name: 'Store credit given by staff', type: 'expense' },
  { code: '6900', name: 'Cash over and short', type: 'expense' },
  { code: '6990', name: 'Other expenses', type: 'expense' },
  { code: '6995', name: 'Rounding', type: 'expense' },
];
const BY_CODE = new Map(ACCOUNTS.map((a) => [a.code, a]));
export const accountName = (code: string) => BY_CODE.get(code)?.name ?? code;

/** Categories offered when staff sort a bank line or add a bill. Short on purpose. */
export const EXPENSE_CATEGORIES = ['6100', '6110', '6120', '6130', '6140', '6150', '6020', '6160', '6170', '6180', '6190', '6990'];

// ---------------------------------------------------------------- saved books state

export interface BankLine {
  id: string;
  /** Shop date, YYYY-MM-DD. */
  date: string;
  description: string;
  /** Money in is positive, money out negative. */
  amountCents: number;
  file?: string;
  importedAt: string;
}

export type BankKind = 'north' | 'whatnot' | 'cash_deposit' | 'owner_in' | 'other_income' | 'expense' | 'bills' | 'sales_tax' | 'owner_draw' | 'transfer';

export const BANK_KIND_NAME: Record<BankKind, string> = {
  north: 'North deposit',
  whatnot: 'Whatnot payout',
  cash_deposit: 'Cash taken to the bank',
  owner_in: 'Owner put money in',
  other_income: 'Other income',
  expense: 'Expense',
  bills: 'Paid a supplier or grader',
  sales_tax: 'Paid sales tax',
  owner_draw: 'Owner draw',
  transfer: 'Transfer to another account',
};

export interface BankTag {
  kind: BankKind;
  /** Expense account for kind expense. */
  account?: string;
  /** For a North deposit matched by hand: which day's batch. */
  batchDate?: string;
  at: string;
  by?: string;
}

export interface ManualExpense {
  id: string;
  date: string;
  vendor: string;
  account: string;
  amountCents: number;
  /** Paid from the drawer, or by the owner personally (counts as money the owner put in). */
  paidFrom: 'cash' | 'owner';
  at: string;
}

export interface BankRule {
  /** Lower-case words that must appear in the bank description. */
  match: string;
  kind: BankKind;
  account?: string;
}

export interface MonthClose {
  month: string;
  at: string;
  by?: string;
  netCents: number;
}

export interface BooksState {
  /** True while the bank lines and opening balance are demo samples. */
  sample: boolean;
  openingCheckingCents: number;
  bank: BankLine[];
  tags: Record<string, BankTag>;
  expenses: ManualExpense[];
  rules: BankRule[];
  closes: MonthClose[];
  seq: number;
}

export function emptyBooks(): BooksState {
  return { sample: false, openingCheckingCents: 0, bank: [], tags: {}, expenses: [], rules: [], closes: [], seq: 0 };
}

export const booksOf = (s: LedgerState): BooksState => s.books ?? emptyBooks();

function editable(state: LedgerState): { s: LedgerState; b: BooksState } {
  const s = clone(state);
  if (!s.books) s.books = emptyBooks();
  return { s, b: s.books };
}

const nid = (b: BooksState, p: string) => `${p}${(++b.seq).toString(36)}`;
const monthOf = (date: string) => date.slice(0, 7);

function assertOpen(b: BooksState, date: string) {
  const last = lastClosedMonth(b);
  if (last && monthOf(date) <= last) throw new LedgerError('bad_state', `${monthLabel(last)} is closed. Reopen it first to change it.`);
}

export function lastClosedMonth(b: BooksState): string | undefined {
  return b.closes.map((c) => c.month).sort().at(-1);
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// ---------------------------------------------------------------- journal

export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
}

export type EntryKind = 'opening' | 'sale' | 'return' | 'receive' | 'buy' | 'adjust' | 'grading' | 'gift' | 'layaway' | 'consign' | 'credit' | 'cash' | 'bank' | 'expense';

export interface JournalEntry {
  id: string;
  date: string;
  kind: EntryKind;
  memo: string;
  lines: JournalLine[];
}

class Entry {
  lines: JournalLine[] = [];
  constructor(
    public id: string,
    public date: string,
    public kind: EntryKind,
    public memo: string,
  ) {}
  dr(account: string, cents: number) {
    if (!cents) return this;
    this.lines.push(cents > 0 ? { account, debit: cents, credit: 0 } : { account, debit: 0, credit: -cents });
    return this;
  }
  cr(account: string, cents: number) {
    return this.dr(account, -cents);
  }
  /** Any gap goes to Rounding so the entry always balances; the gap is reported as an issue. */
  balance(issues: string[]) {
    const gap = this.lines.reduce((n, l) => n + l.debit - l.credit, 0);
    if (gap) {
      this.cr('6995', gap);
      issues.push(`${this.memo}: off by ${(Math.abs(gap) / 100).toFixed(2)}, put in Rounding`);
    }
    return this;
  }
}

/** Which account a payment lands in first. */
function payAccount(p: Payment['processor'] | 'gift' | 'credit' | 'layaway'): string {
  switch (p) {
    case 'north':
    case 'test':
      return '1050';
    case 'whatnot':
      return '1060';
    case 'cash':
      return '1000';
    case 'credit':
      return '2200';
    case 'gift':
      return '2210';
    case 'layaway':
      return '2220';
  }
}

const CREDIT_ACCOUNT: Partial<Record<NonNullable<LedgerState['creditLog']>[number]['kind'], string>> = { prize: '6400', reward: '6410', manual: '6490' };

export interface Books {
  entries: JournalEntry[];
  issues: string[];
  /** First day the books cover. */
  start: string;
  north: NorthBatch[];
  /** Bank line id to the North batch date it matched. */
  northMatches: Record<string, string>;
  /** Bank line id to the supplier bill it paid. */
  billMatches: Record<string, string>;
  bills: SupplierBill[];
}

/** One day of North money: card sales, gift cards and layaway payments, less fees and refunds. */
export interface NorthBatch {
  date: string;
  grossCents: number;
  feeCents: number;
  refundCents: number;
  netCents: number;
  count: number;
  /** The business day North usually pays it out. */
  expected: string;
}

/** A delivery or grading fee the shop owes, from what was received. */
export interface SupplierBill {
  key: string;
  date: string;
  who: string;
  cents: number;
}

/** The business day after a date (weekends skipped). */
export function nextBusinessDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}

const daysApart = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** North money by shop day. Test payments in the demo count as North. */
export function northBatches(s: LedgerState): NorthBatch[] {
  const by = new Map<string, NorthBatch>();
  const add = (at: string | undefined, gross: number, fee: number, refund: number) => {
    if (!at) return;
    const date = shopDate(at);
    const b = by.get(date) ?? { date, grossCents: 0, feeCents: 0, refundCents: 0, netCents: 0, count: 0, expected: nextBusinessDay(date) };
    b.grossCents += gross;
    b.feeCents += fee;
    b.refundCents += refund;
    b.count += 1;
    by.set(date, b);
  };
  const isNorth = (p?: string) => p === 'north' || p === 'test';
  for (const o of Object.values(s.orders)) if (o.status === 'paid' && o.payment && isNorth(o.payment.processor)) add(o.payment.at, o.payment.amountCents, o.payment.feeCents ?? 0, 0);
  for (const r of Object.values(s.returns)) {
    const o = s.orders[r.orderId];
    if (!isNorth(o?.payment?.processor)) continue;
    add(r.at, 0, -r.feeRefundCents, r.lines.reduce((n, l) => n + l.refundCents + (l.taxRefundCents ?? 0), 0));
  }
  for (const g of Object.values(s.giftCards)) if (g.soldVia === 'north') add(g.issuedAt, g.initialCents, 0, 0);
  for (const l of Object.values(s.layaways)) {
    l.payments.forEach((p, i) => {
      if (l.status === 'completed' && i === l.payments.length - 1) return; // on the order already
      if (p.processor === 'north') add(p.at, p.cents, 0, 0);
    });
    if (l.status === 'cancelled' && l.refund?.to === 'north' && l.refund.cents) add(l.closedAt, 0, 0, l.refund.cents);
  }
  return [...by.values()].map((b) => ({ ...b, netCents: b.grossCents - b.feeCents - b.refundCents })).sort((a, b) => a.date.localeCompare(b.date));
}

/** What the shop owes for each delivery and grading return, grouped the way the invoice comes. */
export function supplierBills(s: LedgerState): SupplierBill[] {
  const by = new Map<string, SupplierBill>();
  for (const b of Object.values(s.batches)) {
    const kind = batchKind(s, b);
    if (kind !== 'supplier') continue;
    const key = `${b.supplier ?? 'Supplier'}|${b.reference ?? shopDate(b.receivedAt)}`;
    const x = by.get(key) ?? { key, date: shopDate(b.receivedAt), who: b.supplier ?? 'Supplier', cents: 0 };
    x.cents += b.unitCostCents * b.qtyReceived;
    by.set(key, x);
  }
  for (const x of Object.values(s.grading)) {
    if (x.status !== 'returned' || !x.returnedAt) continue;
    const fees = x.cards.reduce((n, c) => {
      const k = cardCost(x, c);
      return n + k.feeCents + k.shippingCents;
    }, 0);
    if (fees) by.set(`grading|${x.id}`, { key: `grading|${x.id}`, date: shopDate(x.returnedAt), who: `${x.grader} (${x.number})`, cents: fees });
  }
  return [...by.values()].filter((x) => x.cents > 0).sort((a, b) => a.date.localeCompare(b.date));
}

type BatchKind = 'opening' | 'supplier' | 'buy_lot' | 'buy_card' | 'consigned' | 'ticket' | 'graded' | 'split';
function batchKind(s: LedgerState, b: LedgerState['batches'][string]): BatchKind {
  const p = s.products[b.productId];
  if (b.sourceBatchId) return 'split';
  if (b.reference?.startsWith(OPENING_STOCK_REF)) return 'opening';
  if (p?.consignment || b.reference === 'consignment') return 'consigned';
  if (p?.ticketFor) return 'ticket';
  if (b.supplier?.startsWith('Graded by ')) return 'graded';
  if (b.supplier?.startsWith('Bought from ')) return b.reference === 'cash' || b.reference === 'store credit' ? 'buy_card' : 'buy_lot';
  return 'supplier';
}

/** Products whose cost doesn't count as the shop's inventory. */
const notStock = (s: LedgerState, productId: string) => !!(s.products[productId]?.consignment || s.products[productId]?.ticketFor);

/** Auto-matches: deposits that equal a North day to the cent, payments that equal a supplier bill. */
function autoMatch(s: LedgerState, b: BooksState, north: NorthBatch[], bills: SupplierBill[]) {
  const northMatches: Record<string, string> = {};
  const billMatches: Record<string, string> = {};
  const usedBatch = new Set(Object.values(b.tags).filter((t) => t.kind === 'north' && t.batchDate).map((t) => t.batchDate!));
  const usedBill = new Set<string>();
  const lines = [...b.bank].sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id));
  for (const l of lines) {
    if (b.tags[l.id]) continue;
    if (l.amountCents > 0) {
      const hit = north.find((n) => !usedBatch.has(n.date) && n.netCents === l.amountCents && daysApart(n.date, l.date) >= 0 && daysApart(n.date, l.date) <= 5);
      if (hit) {
        usedBatch.add(hit.date);
        northMatches[l.id] = hit.date;
      }
    } else if (l.amountCents < 0) {
      const hit = bills.find((x) => !usedBill.has(x.key) && x.cents === -l.amountCents && daysApart(x.date, l.date) >= -3 && daysApart(x.date, l.date) <= 45);
      if (hit) {
        usedBill.add(hit.key);
        billMatches[l.id] = hit.key;
      }
    }
  }
  void s;
  return { northMatches, billMatches };
}

/** Build the whole journal from the ledger. Pure: same state in, same books out. */
export function buildBooks(s: LedgerState): Books {
  const b = booksOf(s);
  const issues: string[] = [];
  const out: Entry[] = [];
  const e = (id: string, at: string, kind: EntryKind, memo: string) => {
    const x = new Entry(id, at.length > 10 ? shopDate(at) : at, kind, memo);
    out.push(x);
    return x;
  };

  // Opening balances, on the first day anything happened.
  const dates: string[] = [];
  for (const x of Object.values(s.batches)) dates.push(shopDate(x.receivedAt));
  for (const o of Object.values(s.orders)) if (o.paidAt) dates.push(shopDate(o.paidAt));
  for (const l of b.bank) dates.push(l.date);
  const start = dates.sort()[0] ?? shopDate(new Date(0).toISOString());
  const log = s.creditLog ?? [];
  const totalCredit = Object.values(s.customers).reduce((n, c) => n + c.creditCents, 0);
  const openingCredit = totalCredit - log.reduce((n, m) => n + m.cents, 0);
  // Whatever the opening amounts add up to sits in Opening balances equity.
  const opening = b.openingCheckingCents + s.staff.floatCents - openingCredit;
  e('open', start, 'opening', 'Opening balances')
    .dr('1010', b.openingCheckingCents)
    .dr('1000', s.staff.floatCents)
    .cr('2200', openingCredit)
    .cr('3900', opening);

  // Sales.
  for (const o of Object.values(s.orders)) {
    if (o.status !== 'paid' || !o.payment) continue;
    const p = o.payment;
    const x = e(`sale-${o.id}`, p.at, 'sale', `Sale ${o.number}${o.channel === 'counter' ? '' : ` (${o.channel})`}`);
    x.dr(payAccount(p.processor), p.amountCents);
    for (const t of p.tenders ?? []) x.dr(payAccount(t.kind), t.cents);
    x.cr('4000', orderSubtotal(o)).cr('4010', o.shippingChargedCents).cr('2100', o.taxCents ?? 0).cr('2300', p.tipCents);
    x.balance(issues);
    let cost = 0;
    for (const l of o.lines) if (!notStock(s, l.productId)) cost += l.allocations.reduce((n, a) => n + a.qty * a.unitCostCents, 0);
    x.dr('5000', cost).cr('1200', cost);
    if (p.feeCents) x.dr(o.channel === 'whatnot' ? '6010' : '6000', p.feeCents).cr(payAccount(p.processor), p.feeCents);
    if (o.channelFeeCents) x.dr('6010', o.channelFeeCents).cr('1060', o.channelFeeCents);
    // Whatnot takes the label off the payout. Other postage is booked when its bank line is sorted.
    if (o.channel === 'whatnot' && o.shippingCostCents) x.dr('6020', o.shippingCostCents).cr('1060', o.shippingCostCents);
  }

  // Consigned sales: the owner's share is a cost of the sale and money owed.
  for (const c of s.consignment.sales) e(`csl-${c.id}`, c.at, 'consign', c.reversal ? 'Consigned sale returned' : 'Consigned sale, owner share').dr('5010', c.owedCents).cr('2230', c.owedCents);
  for (const p of s.consignment.payouts) e(`cpo-${p.id}`, p.at, 'consign', `Paid consignor ${s.customers[p.consignorId]?.name ?? ''}`.trim()).dr('2230', p.cents).cr(p.to === 'cash' ? '1000' : '2200', p.cents);

  // Returns go back the way they were paid; the units come back into stock at their old cost.
  for (const r of Object.values(s.returns)) {
    const o = s.orders[r.orderId];
    if (!o?.payment) continue;
    const refund = r.lines.reduce((n, l) => n + l.refundCents, 0);
    const tax = r.lines.reduce((n, l) => n + (l.taxRefundCents ?? 0), 0);
    const back = r.lines.filter((l) => !notStock(s, l.productId)).reduce((n, l) => n + l.allocations.reduce((a, x) => a + x.qty * x.unitCostCents, 0), 0);
    const to = payAccount(o.payment.processor);
    e(`ret-${r.id}`, r.at, 'return', `Return on ${o.number}`)
      .dr('4900', refund)
      .dr('2100', tax)
      .cr(to, refund + tax)
      .dr('1200', back)
      .cr('5000', back)
      .dr(to, r.feeRefundCents)
      .cr('6000', r.feeRefundCents);
  }

  // Stock coming in.
  const lotPaid = new Map<string, number>();
  for (const bt of Object.values(s.batches)) {
    const k = batchKind(s, bt);
    const v = bt.unitCostCents * bt.qtyReceived;
    if (k === 'consigned' || k === 'ticket' || !v) continue;
    if (k === 'split') e(`bat-${bt.id}`, bt.receivedAt, 'adjust', 'Case split into boxes').dr('1200', v).cr('1250', v);
    else if (k === 'opening') e(`bat-${bt.id}`, bt.receivedAt, 'opening', `Opening stock (${bt.reference!.slice(OPENING_STOCK_REF.length)})`).dr('1200', v).cr('3900', v);
    else if (k === 'supplier') e(`bat-${bt.id}`, bt.receivedAt, 'receive', `Received from ${bt.supplier ?? 'supplier'}${bt.reference ? ` (${bt.reference})` : ''}`).dr('1200', v).cr('2000', v);
    else if (k === 'buy_card') e(`bat-${bt.id}`, bt.receivedAt, 'buy', `Card bought, ${bt.reference}`).dr('1200', v).cr(bt.reference === 'cash' ? '1000' : '2200', v);
    else if (k === 'buy_lot') lotPaid.set(bt.reference ?? '', (lotPaid.get(bt.reference ?? '') ?? 0) + v);
    else if (k === 'graded') {
      const sub = Object.values(s.grading).find((x) => x.cards.some((c) => c.result?.slabProductId === bt.productId));
      const card = sub?.cards.find((c) => c.result?.slabProductId === bt.productId);
      const raw = card?.rawCostCents ?? 0;
      e(`bat-${bt.id}`, bt.receivedAt, 'grading', `Slab back from grading${bt.reference ? `, ${bt.reference}` : ''}`).dr('1200', v).cr('1210', raw).cr('2000', v - raw);
    }
  }
  for (const l of Object.values(s.buyLots)) {
    if (l.status !== 'received' || !l.receivedAt) continue;
    const cost = lotPaid.get(`${l.number}, ${l.payout}`) ?? 0;
    e(`lot-${l.id}`, l.receivedAt, 'buy', `Bought collection ${l.number} from ${l.seller}`)
      .dr('1200', cost)
      .cr(l.payout === 'cash' ? '1000' : '2200', l.paidCents ?? 0)
      .balance(issues);
  }
  // Grading that came back without a grade: the fee and shipping are a cost of trying.
  for (const x of Object.values(s.grading))
    for (const c of x.cards) if (c.result?.lostCents && x.returnedAt) e(`lost-${x.id}-${c.productId}`, x.returnedAt, 'grading', `${x.number}: card came back with no grade`).dr('5030', c.result.lostCents).cr('2000', c.result.lostCents);

  // Stock moves that change what the shop owns.
  for (const a of s.adjustments) {
    const bt = s.batches[a.batchId];
    if (!bt || notStock(s, bt.productId)) continue;
    const v = a.qty * bt.unitCostCents;
    const name = s.products[bt.productId]?.name ?? 'item';
    if (a.kind === 'inspect_to_damaged' || a.kind === 'count_missing') e(`adj-${a.id}`, a.at, 'adjust', `${a.kind === 'count_missing' ? 'Missing in count' : 'Damaged'}: ${name}`).dr('5020', v).cr('1200', v);
    else if (a.kind === 'count_found') e(`adj-${a.id}`, a.at, 'adjust', `Found in count: ${name}`).dr('1200', v).cr('5020', v);
    else if (a.kind === 'split_out') e(`adj-${a.id}`, a.at, 'adjust', `Case opened: ${name}`).dr('1250', v).cr('1200', v);
    else if (a.kind === 'to_grading') e(`adj-${a.id}`, a.at, 'grading', `Sent to grading: ${name}`).dr('1210', v).cr('1200', v);
    else if (a.kind === 'from_grading') e(`adj-${a.id}`, a.at, 'grading', `Back from grading raw: ${name}`).dr('1200', v).cr('1210', v);
    else if (a.kind === 'event_kit') e(`adj-${a.id}`, a.at, 'adjust', `Used for an event: ${name}`).dr('6190', v).cr('1200', v);
  }

  // Gift cards: money held for whoever has the card.
  for (const g of Object.values(s.giftCards)) {
    e(`gft-${g.id}`, g.issuedAt, 'gift', g.soldVia === 'carried' ? `Gift card ${g.code} carried over` : `Gift card ${g.code} sold`).dr(g.soldVia === 'north' ? '1050' : g.soldVia === 'cash' ? '1000' : g.soldVia === 'carried' ? '3900' : '6420', g.initialCents).cr('2210', g.initialCents);
    for (const h of g.history) if (h.ref.startsWith('voided')) e(`gfv-${g.id}`, h.at, 'gift', `Gift card ${g.code} voided`).dr('2210', -h.cents).cr('4090', -h.cents);
  }

  // Layaways: payments are held until the sale finishes.
  for (const l of Object.values(s.layaways)) {
    l.payments.forEach((p, i) => {
      if (l.status === 'completed' && i === l.payments.length - 1) return;
      e(`lay-${l.id}-${i}`, p.at, 'layaway', `Layaway ${l.number} payment`).dr(payAccount(p.processor), p.cents).cr('2220', p.cents);
    });
    if (l.status === 'cancelled' && l.refund && l.closedAt) {
      const paid = l.refund.cents + l.refund.feeCents;
      e(`lyc-${l.id}`, l.closedAt, 'layaway', `Layaway ${l.number} cancelled`)
        .dr('2220', paid)
        .cr(l.refund.to === 'credit' ? '2200' : l.refund.to === 'cash' ? '1000' : '1050', l.refund.cents)
        .cr('4080', l.refund.feeCents);
    }
  }

  // Store credit the shop gave away (prizes, rewards, staff). Credit from buys and spends is booked above.
  log.forEach((m, i) => {
    const acct = CREDIT_ACCOUNT[m.kind];
    if (acct) e(`crd-${i}`, m.at, 'credit', `Store credit: ${m.reason}`).dr(acct, m.cents).cr('2200', m.cents);
  });

  // The drawer at close.
  for (const c of s.staff.closes) if (c.overShortCents) e(`cls-${c.id}`, c.date, 'cash', `Drawer ${c.overShortCents > 0 ? 'over' : 'short'} on ${c.date}`).dr('1000', c.overShortCents).cr('6900', c.overShortCents);

  // Bills paid from the drawer or by the owner.
  for (const x of b.expenses) e(`exp-${x.id}`, x.date, 'expense', x.vendor).dr(x.account, x.amountCents).cr(x.paidFrom === 'cash' ? '1000' : '3000', x.amountCents);

  // Bank lines.
  const north = northBatches(s);
  const bills = supplierBills(s);
  const { northMatches, billMatches } = autoMatch(s, b, north, bills);
  for (const l of b.bank) {
    const t = b.tags[l.id];
    const kind: BankKind | undefined = t?.kind ?? (northMatches[l.id] ? 'north' : billMatches[l.id] ? 'bills' : undefined);
    const x = e(`bank-${l.id}`, l.date, 'bank', l.description).dr('1010', l.amountCents);
    if (!kind) {
      x.cr('1999', l.amountCents);
      continue;
    }
    const other: Record<BankKind, string> = {
      north: '1050',
      whatnot: '1060',
      cash_deposit: '1000',
      owner_in: '3000',
      other_income: '4090',
      expense: t?.account ?? '6990',
      bills: '2000',
      sales_tax: '2100',
      owner_draw: '3100',
      transfer: '3100',
    };
    x.cr(other[kind], l.amountCents);
  }

  const entries = out.filter((x) => x.lines.length).map((x) => ({ id: x.id, date: x.date, kind: x.kind, memo: x.memo, lines: x.lines }));
  entries.sort((a, c) => a.date.localeCompare(c.date) || (a.kind === 'opening' ? -1 : c.kind === 'opening' ? 1 : 0));
  return { entries, issues, start, north, northMatches, billMatches, bills };
}

// ---------------------------------------------------------------- reports

/** Debit-positive balance of each account from entries dated within [from, to]. */
export function balances(entries: JournalEntry[], from = '0000-00-00', to = '9999-99-99'): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of entries) {
    if (x.date < from || x.date > to) continue;
    for (const l of x.lines) m.set(l.account, (m.get(l.account) ?? 0) + l.debit - l.credit);
  }
  return m;
}

export interface PnlRow {
  code: string;
  name: string;
  cents: number;
}
export interface Pnl {
  from: string;
  to: string;
  income: PnlRow[];
  cogs: PnlRow[];
  expenses: PnlRow[];
  incomeCents: number;
  cogsCents: number;
  grossCents: number;
  expenseCents: number;
  netCents: number;
}

/** Profit and loss for shop dates from..to, inclusive. Income shows as positive. */
export function profitAndLoss(books: Books, from: string, to: string): Pnl {
  const bal = balances(books.entries, from, to);
  const rows = (type: AccountType, sign: number) =>
    ACCOUNTS.filter((a) => a.type === type && bal.get(a.code))
      .map((a) => ({ code: a.code, name: a.name, cents: sign * (bal.get(a.code) ?? 0) }));
  const income = rows('income', -1);
  const cogs = rows('cogs', 1);
  const expenses = rows('expense', 1);
  const sum = (r: PnlRow[]) => r.reduce((n, x) => n + x.cents, 0);
  const incomeCents = sum(income);
  const cogsCents = sum(cogs);
  const expenseCents = sum(expenses);
  return { from, to, income, cogs, expenses, incomeCents, cogsCents, grossCents: incomeCents - cogsCents, expenseCents, netCents: incomeCents - cogsCents - expenseCents };
}

export interface BalanceSheet {
  asOf: string;
  assets: PnlRow[];
  liabilities: PnlRow[];
  equity: PnlRow[];
  assetCents: number;
  liabilityCents: number;
  equityCents: number;
}

/** What the shop owns and owes on a date. Profit to date shows as one equity line. */
export function balanceSheet(books: Books, asOf: string): BalanceSheet {
  const bal = balances(books.entries, '0000-00-00', asOf);
  const rows = (type: AccountType, sign: number) => ACCOUNTS.filter((a) => a.type === type && bal.get(a.code)).map((a) => ({ code: a.code, name: a.name, cents: sign * (bal.get(a.code) ?? 0) }));
  const assets = rows('asset', 1);
  const liabilities = rows('liability', -1);
  const equity = rows('equity', -1);
  const earnings = -ACCOUNTS.filter((a) => ['income', 'cogs', 'expense'].includes(a.type)).reduce((n, a) => n + (bal.get(a.code) ?? 0), 0);
  if (earnings) equity.push({ code: '3999', name: 'Profit to date', cents: earnings });
  const sum = (r: PnlRow[]) => r.reduce((n, x) => n + x.cents, 0);
  return { asOf, assets, liabilities, equity, assetCents: sum(assets), liabilityCents: sum(liabilities), equityCents: sum(equity) };
}

export interface TrialRow {
  code: string;
  name: string;
  debit: number;
  credit: number;
}

export function trialBalance(books: Books, asOf = '9999-99-99'): { rows: TrialRow[]; debit: number; credit: number } {
  const bal = balances(books.entries, '0000-00-00', asOf);
  const rows = ACCOUNTS.filter((a) => bal.get(a.code)).map((a) => {
    const v = bal.get(a.code)!;
    return { code: a.code, name: a.name, debit: v > 0 ? v : 0, credit: v < 0 ? -v : 0 };
  });
  return { rows, debit: rows.reduce((n, r) => n + r.debit, 0), credit: rows.reduce((n, r) => n + r.credit, 0) };
}

// ---------------------------------------------------------------- checks against the rest of the shop

export interface BooksCheck {
  id: string;
  label: string;
  ok: boolean;
  booksCents: number;
  shopCents: number;
  /** What to do when it's off. */
  fix: string;
}

/**
 * Each account the shop can count another way, compared to the books: inventory against stock on hand,
 * tax against the sales tax report, credit and gift cards against customer balances, North against deposits.
 * When all of these agree, the books tie out to the rest of the shop.
 */
export function booksChecks(s: LedgerState, books: Books, nowIso: string): BooksCheck[] {
  const bal = balances(books.entries);
  const get = (code: string, sign = 1) => sign * (bal.get(code) ?? 0);
  const debits = books.entries.reduce((n, x) => n + x.lines.reduce((a, l) => a + l.debit, 0), 0);
  const credits = books.entries.reduce((n, x) => n + x.lines.reduce((a, l) => a + l.credit, 0), 0);
  const atGrading = Object.values(s.grading).reduce((n, x) => n + x.cards.filter((c) => !c.result).reduce((a, c) => a + c.rawCostCents, 0), 0);
  const tax = taxReport(s, '0000', '9999').taxCents;
  const taxPaid = booksOf(s).bank.filter((l) => booksOf(s).tags[l.id]?.kind === 'sales_tax').reduce((n, l) => n - l.amountCents, 0);
  const credit = Object.values(s.customers).reduce((n, c) => n + c.creditCents, 0);
  const gifts = Object.values(s.giftCards).reduce((n, g) => n + g.balanceCents, 0);
  const lay = Object.values(s.layaways).filter((l) => l.status === 'open').reduce((n, l) => n + l.payments.reduce((a, p) => a + p.cents, 0), 0);
  const owed = s.consignment.sales.reduce((n, x) => n + x.owedCents, 0) - s.consignment.payouts.reduce((n, p) => n + p.cents, 0);
  const matched = new Set([...Object.values(books.northMatches), ...Object.values(booksOf(s).tags).filter((t) => t.kind === 'north' && t.batchDate).map((t) => t.batchDate!)]);
  const handNorth = booksOf(s).bank.filter((l) => booksOf(s).tags[l.id]?.kind === 'north' && !booksOf(s).tags[l.id]?.batchDate).reduce((n, l) => n + l.amountCents, 0);
  const inTransit = books.north.filter((n) => !matched.has(n.date)).reduce((a, n) => a + n.netCents, 0) - handNorth;
  const bank = booksOf(s).openingCheckingCents + booksOf(s).bank.reduce((n, l) => n + l.amountCents, 0);
  const c = (id: string, label: string, booksCents: number, shopCents: number, fix: string): BooksCheck => ({ id, label, ok: booksCents === shopCents, booksCents, shopCents, fix });
  return [
    c('balanced', 'Debits equal credits', debits, credits, 'Something was booked one-sided. Tell the developer; this should never happen.'),
    c('inventory', 'Inventory matches stock on hand at cost', get('1200'), inventoryValue(s, nowIso).costCents, 'A stock change was made outside a sale, receive, count or return. Do a count on the items that moved.'),
    c('grading', 'Cards out for grading match open submissions', get('1210'), atGrading, 'Check the open grading submissions.'),
    c('splits', 'Case splits clear to zero', get('1250'), 0, 'A case split left cents behind. Ask the accountant to write off the difference.'),
    c('tax', 'Sales tax to pay matches the tax report, less tax paid', get('2100', -1), tax - taxPaid, 'Sort the sales tax payment in the bank lines, or check returns that gave tax back.'),
    c('credit', 'Store credit owed matches customer balances', get('2200', -1), credit, 'Look at recent store credit changes in History.'),
    c('gift', 'Gift cards owed match card balances', get('2210', -1), gifts, 'Look at recent gift card activity.'),
    c('layaway', 'Layaway deposits match open layaways', get('2220', -1), lay, 'Check open layaways.'),
    c('consign', 'Owed to consignors matches consignment balances', get('2230', -1), owed, 'Check consignment payouts.'),
    c('north', 'North on the way matches days not deposited yet', get('1050'), inTransit, 'Match the deposit by hand, or ask North about the missing day.'),
    c('bank', 'Checking matches the bank file', get('1010'), bank, 'Import the missing bank file, or fix the opening balance.'),
    c('sorted', 'Every bank line is sorted', get('1999'), 0, 'Sort the bank lines that are still open.'),
  ];
}

// ---------------------------------------------------------------- bank lines: import, sort, match

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Read a bank CSV export: a date, a description, and an amount (or separate money in and out columns). */
export function parseBankCsv(text: string): { lines: Omit<BankLine, 'id' | 'importedAt' | 'file'>[]; skipped: number } {
  const rows = csvRows(text).filter((r) => r.some((c) => c.trim()));
  if (rows.length < 2) throw new LedgerError('invalid', 'That file has no rows to read');
  const hi = rows.findIndex((r) => r.some((c) => /date/i.test(c)));
  if (hi < 0) throw new LedgerError('invalid', 'No Date column. Export the account activity as CSV from the bank and try again.');
  const head = rows[hi].map((h) => h.trim().toLowerCase());
  // Patterns in order of preference: Description beats Details when a file has both.
  const col = (...names: RegExp[]) => {
    for (const n of names) {
      const i = head.findIndex((h) => n.test(h));
      if (i >= 0) return i;
    }
    return -1;
  };
  const di = col(/^(posting |transaction |post )?date$/, /date/);
  const de = col(/desc/, /memo/, /payee/, /name/, /details/);
  const am = col(/^amount$/, /amount/);
  const inn = col(/credit/, /deposit/, /money in/);
  const outt = col(/debit/, /withdraw/, /money out/);
  if (di < 0 || de < 0 || (am < 0 && (inn < 0 || outt < 0))) throw new LedgerError('invalid', 'Need Date, Description and Amount columns (or money in and money out)');
  const lines: Omit<BankLine, 'id' | 'importedAt' | 'file'>[] = [];
  let skipped = 0;
  for (const r of rows.slice(hi + 1)) {
    const date = toIsoDate(r[di] ?? '');
    const amt = am >= 0 ? cents(r[am]) : (cents(r[inn]) ?? 0) - Math.abs(cents(r[outt]) ?? 0);
    if (!date || amt === undefined || amt === 0) {
      skipped += 1;
      continue;
    }
    lines.push({ date, description: (r[de] ?? '').trim() || 'No description', amountCents: amt });
  }
  return { lines, skipped };
}

function cents(v: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const t = v.trim();
  if (!t) return undefined;
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-') || t.endsWith('-');
  const n = Number(t.replace(/[()$,\s-]/g, ''));
  if (!Number.isFinite(n)) return undefined;
  return Math.round(n * 100) * (neg ? -1 : 1);
}

function toIsoDate(v: string): string | undefined {
  const t = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(t);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return undefined;
}

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Sample checking balance on the day the books start, so the sample bank file doesn't run negative. */
export const SAMPLE_OPENING_CHECKING_CENTS = 2_000_000;

/**
 * Add bank lines. A file can be loaded twice: a line is skipped when the books already hold as many lines
 * with the same date, amount and description as this file has. Two real $5 deposits on one day both stay.
 */
export function importBankLines(state: LedgerState, input: { lines: Omit<BankLine, 'id' | 'importedAt' | 'file'>[]; file?: string; at: string; sample?: boolean }): { state: LedgerState; added: number; duplicates: number } {
  // A file with no lines would still replace the sample bank, leaving nothing. Refuse it here, not only on the screen,
  // so the server and shared mode get the same rule.
  if (!input.sample && input.lines.length === 0) throw new LedgerError('invalid', 'That bank file has no lines in it. Nothing was changed.');
  const { s, b } = editable(state);
  // The shop's real bank file replaces the sample lines.
  if (!input.sample && b.sample) {
    const keep = b.bank.filter((l) => l.file !== 'sample');
    for (const l of b.bank) if (l.file === 'sample') delete b.tags[l.id];
    b.bank = keep;
    if (b.openingCheckingCents === SAMPLE_OPENING_CHECKING_CENTS) b.openingCheckingCents = 0;
    b.sample = false;
  }
  const key = (l: { date: string; amountCents: number; description: string }) => `${l.date}|${l.amountCents}|${norm(l.description)}`;
  const have = new Map<string, number>();
  for (const l of b.bank) have.set(key(l), (have.get(key(l)) ?? 0) + 1);
  const incoming = new Map<string, number>();
  let added = 0;
  let duplicates = 0;
  for (const l of input.lines) {
    if (!Number.isInteger(l.amountCents)) throw new LedgerError('invalid', 'Bank amounts must be whole cents');
    const k = key(l);
    const n = (incoming.get(k) ?? 0) + 1;
    incoming.set(k, n);
    if (n <= (have.get(k) ?? 0)) {
      duplicates += 1;
      continue;
    }
    b.bank.push({ id: nid(b, 'bnk'), date: l.date, description: l.description, amountCents: l.amountCents, file: input.file, importedAt: input.at });
    added += 1;
  }
  if (input.sample) {
    b.sample = true;
    if (!b.openingCheckingCents) b.openingCheckingCents = SAMPLE_OPENING_CHECKING_CENTS;
  }
  return { state: s, added, duplicates };
}

export function setOpeningChecking(state: LedgerState, cents: number): LedgerState {
  if (!Number.isInteger(cents)) throw new LedgerError('invalid', 'Opening balance must be whole cents');
  const { s, b } = editable(state);
  b.openingCheckingCents = cents;
  return s;
}

/** Sort one bank line. With remember, lines with the same words get the same suggestion next time. */
export function tagBankLine(state: LedgerState, input: { id: string; kind: BankKind; account?: string; batchDate?: string; remember?: boolean; at: string; by?: string }): LedgerState {
  const { s, b } = editable(state);
  const l = b.bank.find((x) => x.id === input.id);
  if (!l) throw new LedgerError('not_found', 'No such bank line');
  assertOpen(b, l.date);
  const inKinds: BankKind[] = ['north', 'whatnot', 'cash_deposit', 'owner_in', 'other_income'];
  if (l.amountCents > 0 !== inKinds.includes(input.kind) && input.kind !== 'transfer' && input.kind !== 'expense') throw new LedgerError('invalid', `${BANK_KIND_NAME[input.kind]} doesn't fit money ${l.amountCents > 0 ? 'coming in' : 'going out'}`);
  if (input.kind === 'expense' && !EXPENSE_CATEGORIES.includes(input.account ?? '')) throw new LedgerError('invalid', 'Pick a category');
  b.tags[l.id] = { kind: input.kind, account: input.kind === 'expense' ? input.account : undefined, batchDate: input.batchDate, at: input.at, by: input.by };
  if (input.remember) {
    const match = ruleWords(l.description);
    b.rules = b.rules.filter((r) => r.match !== match);
    if (match) b.rules.push({ match, kind: input.kind, account: input.kind === 'expense' ? input.account : undefined });
  }
  return s;
}

export function untagBankLine(state: LedgerState, id: string): LedgerState {
  const { s, b } = editable(state);
  const l = b.bank.find((x) => x.id === id);
  if (!l) throw new LedgerError('not_found', 'No such bank line');
  assertOpen(b, l.date);
  delete b.tags[id];
  return s;
}

/** The first two words of a description, without numbers: "ADOBE CREATIVE 8891" becomes "adobe creative". */
export function ruleWords(desc: string): string {
  return norm(desc)
    .split(' ')
    .filter((w) => w && !/\d/.test(w) && !['ach', 'pos', 'debit', 'purchase', 'card', 'online', 'payment', 'pmt', 'sample'].includes(w))
    .slice(0, 2)
    .join(' ');
}

export interface BankRow {
  line: BankLine;
  /** What the line is booked as, if anything. */
  booked?: { kind: BankKind; account?: string; how: 'auto' | 'staff'; detail: string };
  /** A guess from a saved rule, waiting for a tap. */
  suggest?: BankRule;
}

/** Every bank line with how it's booked or what to do with it. Open lines first, newest first. */
export function bankRows(s: LedgerState, books: Books): BankRow[] {
  const b = booksOf(s);
  const rows = b.bank.map((line): BankRow => {
    const t = b.tags[line.id];
    if (t) return { line, booked: { kind: t.kind, account: t.account, how: 'staff', detail: t.kind === 'expense' ? accountName(t.account ?? '6990') : BANK_KIND_NAME[t.kind] } };
    const nd = books.northMatches[line.id];
    if (nd) return { line, booked: { kind: 'north', how: 'auto', detail: `North sales from ${nd}` } };
    const bill = books.billMatches[line.id];
    if (bill) return { line, booked: { kind: 'bills', how: 'auto', detail: `Paid ${books.bills.find((x) => x.key === bill)?.who ?? 'a supplier'}` } };
    const words = norm(line.description);
    const suggest = b.rules.find((r) => words.includes(r.match));
    return { line, suggest };
  });
  return rows.sort((a, c) => Number(!!a.booked) - Number(!!c.booked) || c.line.date.localeCompare(a.line.date));
}

// ---------------------------------------------------------------- bills paid outside the bank

export function addExpense(state: LedgerState, input: { date: string; vendor: string; account: string; amountCents: number; paidFrom: 'cash' | 'owner'; at: string }): LedgerState {
  if (!input.vendor.trim()) throw new LedgerError('invalid', 'Who was it paid to?');
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new LedgerError('invalid', 'Enter the amount');
  if (!EXPENSE_CATEGORIES.includes(input.account)) throw new LedgerError('invalid', 'Pick a category');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new LedgerError('invalid', 'Pick a date');
  const { s, b } = editable(state);
  assertOpen(b, input.date);
  b.expenses.push({ id: nid(b, 'exp'), date: input.date, vendor: input.vendor.trim(), account: input.account, amountCents: input.amountCents, paidFrom: input.paidFrom, at: input.at });
  return s;
}

export function removeExpense(state: LedgerState, id: string): LedgerState {
  const { s, b } = editable(state);
  const x = b.expenses.find((e) => e.id === id);
  if (!x) throw new LedgerError('not_found', 'No such bill');
  assertOpen(b, x.date);
  b.expenses = b.expenses.filter((e) => e.id !== id);
  return s;
}

// ---------------------------------------------------------------- month close

/** Close a month: its bank lines and bills are locked, and its profit is kept to compare later. */
export function closeMonth(state: LedgerState, month: string, at: string, by?: string): LedgerState {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new LedgerError('invalid', 'Pick a month');
  if (month >= monthOf(shopDate(at))) throw new LedgerError('bad_state', 'Close a month once it has ended');
  const books = buildBooks(state);
  const open = bankRows(state, books).filter((r) => !r.booked && monthOf(r.line.date) <= month);
  if (open.length) throw new LedgerError('bad_state', `Sort the ${open.length} open bank line${open.length === 1 ? '' : 's'} from ${monthLabel(month)} first`);
  const { s, b } = editable(state);
  if (b.closes.some((c) => c.month === month)) throw new LedgerError('bad_state', `${monthLabel(month)} is already closed`);
  const p = profitAndLoss(books, `${month}-01`, `${month}-31`);
  b.closes.push({ month, at, by, netCents: p.netCents });
  return s;
}

export function reopenMonth(state: LedgerState, month: string): LedgerState {
  const { s, b } = editable(state);
  if (lastClosedMonth(b) !== month) throw new LedgerError('bad_state', 'Only the last closed month can be reopened');
  b.closes = b.closes.filter((c) => c.month !== month);
  return s;
}

/** Closed months whose profit moved after the close, because something dated in them changed. */
export function changedSinceClose(s: LedgerState, books: Books): { month: string; wasCents: number; nowCents: number }[] {
  return booksOf(s)
    .closes.map((c) => ({ month: c.month, wasCents: c.netCents, nowCents: profitAndLoss(books, `${c.month}-01`, `${c.month}-31`).netCents }))
    .filter((x) => x.wasCents !== x.nowCents);
}

// ---------------------------------------------------------------- accountant files

const money2 = (c: number) => (c / 100).toFixed(2);
const usDate = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`;
const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * Journal entries for a date range, in the column layout QuickBooks Online's journal import reads.
 * Daily mode sums each day into one entry per day, the way most accountants want a store's sales.
 */
export function journalCsv(books: Books, from: string, to: string, mode: 'daily' | 'detail' = 'daily'): { csv: string; entries: number } {
  const inRange = books.entries.filter((x) => x.date >= from && x.date <= to);
  const header = 'Journal No,Journal Date,Account,Debits,Credits,Description';
  const out: string[] = [header];
  let n = 0;
  if (mode === 'detail') {
    // Numbered by day, so a second export never reuses a number QuickBooks already has.
    const perDay = new Map<string, number>();
    for (const x of inRange) {
      n += 1;
      const k = (perDay.get(x.date) ?? 0) + 1;
      perDay.set(x.date, k);
      for (const l of x.lines) out.push([`DEPOT-${x.date.replace(/-/g, '')}-${k}`, usDate(x.date), csvCell(`${l.account} ${accountName(l.account)}`), l.debit ? money2(l.debit) : '', l.credit ? money2(l.credit) : '', csvCell(x.memo)].join(','));
    }
    return { csv: out.join('\n') + '\n', entries: n };
  }
  const days = [...new Set(inRange.map((x) => x.date))].sort();
  for (const d of days) {
    const bal = balances(inRange.filter((x) => x.date === d));
    const lines = ACCOUNTS.filter((a) => bal.get(a.code));
    if (!lines.length) continue;
    n += 1;
    for (const a of lines) {
      const v = bal.get(a.code)!;
      out.push([`DEPOT-${d.replace(/-/g, '')}`, usDate(d), csvCell(`${a.code} ${a.name}`), v > 0 ? money2(v) : '', v < 0 ? money2(-v) : '', csvCell(`Depot OS daily summary ${d}`)].join(','));
    }
  }
  return { csv: out.join('\n') + '\n', entries: n };
}

export function pnlCsv(p: Pnl): string {
  const lines = ['Section,Account,Amount'];
  for (const r of p.income) lines.push(`Income,${csvCell(`${r.code} ${r.name}`)},${money2(r.cents)}`);
  lines.push(`Income,Total income,${money2(p.incomeCents)}`);
  for (const r of p.cogs) lines.push(`Cost of goods,${csvCell(`${r.code} ${r.name}`)},${money2(r.cents)}`);
  lines.push(`Cost of goods,Gross profit,${money2(p.grossCents)}`);
  for (const r of p.expenses) lines.push(`Expenses,${csvCell(`${r.code} ${r.name}`)},${money2(r.cents)}`);
  lines.push(`Expenses,Total expenses,${money2(p.expenseCents)}`);
  lines.push(`Net,Net profit,${money2(p.netCents)}`);
  return lines.join('\n') + '\n';
}

/** The balance sheet as the accountant's file: what the shop owns, owes and is worth on one date. */
export function balanceSheetCsv(b: BalanceSheet): string {
  const lines = [`Section,Account,Amount as of ${b.asOf}`];
  for (const r of b.assets) lines.push(`Assets,${csvCell(`${r.code} ${r.name}`)},${money2(r.cents)}`);
  lines.push(`Assets,Total assets,${money2(b.assetCents)}`);
  for (const r of b.liabilities) lines.push(`Liabilities,${csvCell(`${r.code} ${r.name}`)},${money2(r.cents)}`);
  lines.push(`Liabilities,Total liabilities,${money2(b.liabilityCents)}`);
  for (const r of b.equity) lines.push(`Equity,${csvCell(`${r.code} ${r.name}`)},${money2(r.cents)}`);
  lines.push(`Equity,Total equity,${money2(b.equityCents)}`);
  lines.push(`Check,Liabilities and equity,${money2(b.liabilityCents + b.equityCents)}`);
  return lines.join('\n') + '\n';
}

export function trialBalanceCsv(t: ReturnType<typeof trialBalance>): string {
  const lines = ['Account,Debit,Credit'];
  for (const r of t.rows) lines.push(`${csvCell(`${r.code} ${r.name}`)},${r.debit ? money2(r.debit) : ''},${r.credit ? money2(r.credit) : ''}`);
  lines.push(`Total,${money2(t.debit)},${money2(t.credit)}`);
  return lines.join('\n') + '\n';
}

export function chartCsv(): string {
  return ['Code,Name,Type', ...ACCOUNTS.map((a) => `${a.code},${csvCell(a.name)},${a.type}`)].join('\n') + '\n';
}

// ---------------------------------------------------------------- sample bank file

/**
 * A made-up bank file for the demo: each North day deposited the next business day to the cent,
 * each delivery paid a few days later, and a handful of ordinary bills. Every line says SAMPLE.
 */
export function sampleBankLines(s: LedgerState, nowIso: string): Omit<BankLine, 'id' | 'importedAt' | 'file'>[] {
  const today = shopDate(nowIso);
  const books = buildBooks(s);
  const out: Omit<BankLine, 'id' | 'importedAt' | 'file'>[] = [];
  for (const n of books.north) if (n.expected < today && n.netCents) out.push({ date: n.expected, description: `SAMPLE NORTH MERCHANT DEP ${n.date.replace(/-/g, '')}`, amountCents: n.netCents });
  for (const x of books.bills) {
    const d = nextBusinessDay(nextBusinessDay(x.date));
    if (d < today) out.push({ date: d, description: `SAMPLE ACH ${x.who.toUpperCase().slice(0, 30)}`, amountCents: -x.cents });
  }
  const month = today.slice(0, 7);
  const first = `${month}-01`;
  const fixed: [string, string, number][] = [
    [first, 'SAMPLE RENT', -180000],
    [`${month}-02`, 'SAMPLE DUQUESNE LIGHT', -21480],
    [`${month}-03`, 'SAMPLE ADOBE CREATIVE', -2299],
    [`${month}-03`, 'SAMPLE ULINE SUPPLIES TOPLOADERS', -8640],
  ];
  for (const [d, desc, c] of fixed) if (d < today) out.push({ date: d, description: desc, amountCents: c });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
