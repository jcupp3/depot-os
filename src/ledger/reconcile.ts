// End of day against North (BACKLOG 54): every card payment the ledger recorded for a shop day, matched to the
// transactions in North's settlement for that business day. Balanced means the same count and the same money to the
// penny, with nothing left over on either side. Mismatches name the exact transactions.
//
// North's report columns are a guess until North sends a real report; add the real names to NORTH_COLUMNS.
// The settlement shape matches `Settlement` in src/contract/payments.ts.
import { findColumns, parseCents, readCsv } from './csv';
import { fmt, setPaymentFee } from './ledger';
import { isDayString, shopDay } from './shopTime';
import { LedgerError, type LedgerState } from './types';
import { whatnotDate } from './whatnot';

export interface SettlementTxn {
  transactionId: string;
  kind: 'sale' | 'refund';
  /** Positive for a sale, negative for a refund. */
  amountCents: number;
  feeCents: number;
  at: string;
  reference?: string;
}

export interface SettlementBatch {
  batchId: string;
  businessDate: string;
  depositDate?: string;
  count: number;
  grossCents: number;
  feeCents: number;
  netCents: number;
  transactions: SettlementTxn[];
}

/** A card payment or refund as the ledger has it. */
export interface LedgerCardTxn {
  /** North's id, when the ledger has it. Gift cards sold on a card don't keep one yet. */
  transactionId?: string;
  kind: 'sale' | 'refund';
  amountCents: number;
  /** The fee the ledger knows, if North's reporting has filled it in. */
  feeCents?: number;
  at: string;
  /** What it was in Depot: an order number, a layaway, a gift card. */
  ref: string;
  orderId?: string;
}

export interface Reconciliation {
  businessDate: string;
  /** feesMissing: sales on an order still waiting for North's fee. */
  ledger: { count: number; grossCents: number; refundsCents: number; feesKnownCents: number; feesMissing: number };
  north: { count: number; grossCents: number; refundsCents: number; feeCents: number; netCents: number };
  matched: { transactionId: string; amountCents: number; ref: string; by: 'id' | 'amount' }[];
  /** Same transaction id, different money. */
  amountMismatches: { transactionId: string; ledgerCents: number; northCents: number; ref: string }[];
  onlyInLedger: LedgerCardTxn[];
  onlyInNorth: SettlementTxn[];
  /** North's gross minus the ledger's gross; zero when balanced. */
  differenceCents: number;
  balanced: boolean;
  /** One plain line for the close screen. */
  summary: string;
}

/** Every North card payment and refund in the ledger on one shop day (America/New_York). */
export function ledgerCardTxns(s: LedgerState, date: string): LedgerCardTxn[] {
  const out: LedgerCardTxn[] = [];
  const on = (iso?: string) => !!iso && shopDay(iso) === date;
  for (const o of Object.values(s.orders)) {
    const p = o.payment;
    if (!p || (p.processor !== 'north' && p.processor !== 'test') || !p.amountCents || !on(p.at)) continue;
    out.push({ transactionId: p.transactionId, kind: 'sale', amountCents: p.amountCents, feeCents: p.feeCents, at: p.at, ref: `Sale ${o.number}`, orderId: o.id });
  }
  for (const l of Object.values(s.layaways)) {
    l.payments.forEach((p, i) => {
      if (p.processor !== 'north' || !on(p.at)) return;
      // The payment that finishes a layaway is already on its order.
      if (l.status === 'completed' && i === l.payments.length - 1) return;
      out.push({ transactionId: p.transactionId, kind: 'sale', amountCents: p.cents, at: p.at, ref: `Layaway ${l.number}` });
    });
    if (l.status === 'cancelled' && l.refund?.to === 'north' && l.refund.cents && on(l.closedAt)) {
      out.push({ kind: 'refund', amountCents: -l.refund.cents, at: l.closedAt!, ref: `Layaway ${l.number} refund` });
    }
  }
  for (const g of Object.values(s.giftCards)) {
    if (g.soldVia === 'north' && on(g.issuedAt)) out.push({ kind: 'sale', amountCents: g.initialCents, at: g.issuedAt, ref: `Gift card ${g.code}` });
  }
  for (const r of Object.values(s.returns)) {
    if (!r.refundTransactionId || !on(r.at)) continue;
    const o = s.orders[r.orderId];
    if (o?.payment?.processor !== 'north' && o?.payment?.processor !== 'test') continue;
    const cents = r.lines.reduce((n, l) => n + l.refundCents + (l.taxRefundCents ?? 0), 0);
    out.push({ transactionId: r.refundTransactionId, kind: 'refund', amountCents: -cents, at: r.at, ref: `Return on ${o.number}`, orderId: o.id });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** Match the ledger's card day to North's settlement for that business date. */
export function reconcileDay(s: LedgerState, date: string, batches: SettlementBatch[]): Reconciliation {
  const ours = ledgerCardTxns(s, date);
  const theirs = batches.filter((b) => b.businessDate === date).flatMap((b) => b.transactions);
  const matched: Reconciliation['matched'] = [];
  const amountMismatches: Reconciliation['amountMismatches'] = [];
  const leftOurs: LedgerCardTxn[] = [];
  const leftTheirs = new Map(theirs.map((t, i) => [i, t]));
  const byId = new Map<string, number>();
  theirs.forEach((t, i) => byId.set(t.transactionId, i));

  for (const o of ours) {
    const i = o.transactionId ? byId.get(o.transactionId) : undefined;
    if (i === undefined || !leftTheirs.has(i)) {
      leftOurs.push(o);
      continue;
    }
    const t = leftTheirs.get(i)!;
    leftTheirs.delete(i);
    if (t.amountCents === o.amountCents) matched.push({ transactionId: t.transactionId, amountCents: t.amountCents, ref: o.ref, by: 'id' });
    else amountMismatches.push({ transactionId: t.transactionId, ledgerCents: o.amountCents, northCents: t.amountCents, ref: o.ref });
  }
  // Payments the ledger has without a North id (gift cards today) match one-to-one on kind and amount.
  const onlyInLedger: LedgerCardTxn[] = [];
  for (const o of leftOurs) {
    if (o.transactionId) {
      onlyInLedger.push(o);
      continue;
    }
    const hit = [...leftTheirs].find(([, t]) => t.kind === o.kind && t.amountCents === o.amountCents && !ours.some((x) => x.transactionId === t.transactionId));
    if (!hit) {
      onlyInLedger.push(o);
      continue;
    }
    leftTheirs.delete(hit[0]);
    matched.push({ transactionId: hit[1].transactionId, amountCents: hit[1].amountCents, ref: o.ref, by: 'amount' });
  }
  const onlyInNorth = [...leftTheirs.values()];

  const sales = (xs: { kind: string; amountCents: number }[]) => xs.filter((x) => x.kind === 'sale').reduce((n, x) => n + x.amountCents, 0);
  const refunds = (xs: { kind: string; amountCents: number }[]) => xs.filter((x) => x.kind === 'refund').reduce((n, x) => n + x.amountCents, 0);
  const ledger = {
    count: ours.length,
    grossCents: sales(ours),
    refundsCents: refunds(ours),
    feesKnownCents: ours.reduce((n, o) => n + (o.feeCents ?? 0), 0),
    // Only sales on an order have a place for the fee; gift cards and layaway payments don't yet.
    feesMissing: ours.filter((o) => o.kind === 'sale' && o.orderId && o.feeCents === undefined).length,
  };
  const day = batches.filter((b) => b.businessDate === date);
  const north = {
    count: theirs.length,
    grossCents: sales(theirs),
    refundsCents: refunds(theirs),
    feeCents: day.reduce((n, b) => n + b.feeCents, 0),
    netCents: day.reduce((n, b) => n + b.netCents, 0),
  };
  const differenceCents = north.grossCents + north.refundsCents - (ledger.grossCents + ledger.refundsCents);
  const balanced = differenceCents === 0 && amountMismatches.length === 0 && onlyInLedger.length === 0 && onlyInNorth.length === 0 && ledger.count === north.count;
  const summary = balanced
    ? `${date}: balanced. ${north.count} card transactions, ${fmt(north.grossCents + north.refundsCents)}, fees ${fmt(north.feeCents)}, deposit ${fmt(north.netCents)}.`
    : `${date}: off by ${fmt(Math.abs(differenceCents))} (North ${differenceCents >= 0 ? 'higher' : 'lower'}). ${onlyInLedger.length} only in Depot, ${onlyInNorth.length} only in North, ${amountMismatches.length} with different amounts.`;
  return { businessDate: date, ledger, north, matched, amountMismatches, onlyInLedger, onlyInNorth, differenceCents, balanced, summary };
}

/** Fill in each sale's card fee from North where the ledger doesn't have it yet. Matched by transaction id only. */
export function applySettlementFees(state: LedgerState, batches: SettlementBatch[], at: string): { state: LedgerState; filled: number } {
  const fees = new Map<string, number>();
  for (const b of batches) for (const t of b.transactions) if (t.kind === 'sale') fees.set(t.transactionId, t.feeCents);
  let s = state;
  let filled = 0;
  for (const o of Object.values(state.orders)) {
    const p = o.payment;
    if (!p?.transactionId || p.feeCents !== undefined || (p.processor !== 'north' && p.processor !== 'test')) continue;
    const fee = fees.get(p.transactionId);
    if (fee === undefined) continue;
    s = setPaymentFee(s, o.id, fee, at);
    filled += 1;
  }
  return { state: s, filled };
}

// ---------------------------------------------------------------- reading North's report

export const NORTH_COLUMNS = {
  batchId: ['batch id', 'batch', 'batch number', 'batch #'],
  businessDate: ['business date', 'batch date', 'settlement date', 'date'],
  depositDate: ['deposit date', 'funding date', 'funded date'],
  transactionId: ['transaction id', 'transaction', 'txn id', 'reference number', 'trans id'],
  type: ['type', 'transaction type', 'card type action'],
  amount: ['amount', 'transaction amount', 'gross amount', 'sale amount'],
  fee: ['fee', 'fees', 'processing fee', 'discount fee', 'total fees'],
  time: ['time', 'transaction time', 'transaction date', 'auth date'],
  reference: ['invoice', 'invoice number', 'order', 'order number', 'ticket'],
} as const;

/** North's settlement report, one row per transaction, into batches. Every bad row is listed; nothing is guessed. */
export function parseNorthSettlement(text: string): { batches: SettlementBatch[]; problems: { row: number; reason: string }[] } {
  const rows = readCsv(text);
  if (rows.length < 2) return { batches: [], problems: [{ row: 1, reason: 'The file has no transactions in it' }] };
  const { cols, missing } = findColumns<keyof typeof NORTH_COLUMNS>(rows[0], NORTH_COLUMNS, ['businessDate', 'transactionId', 'amount']);
  if (missing.length) return { batches: [], problems: [{ row: 1, reason: `Missing columns: ${missing.join(', ')}. Is this North's settlement report?` }] };
  const cell = (r: string[], f: keyof typeof NORTH_COLUMNS) => (cols[f] === undefined ? '' : (r[cols[f]!] ?? ''));
  const problems: { row: number; reason: string }[] = [];
  const batches = new Map<string, SettlementBatch>();
  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    const date = cell(r, 'businessDate');
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? null : whatnotDate(date);
    const businessDate = isDayString(date) ? date : parsed ? shopDay(parsed) : null;
    if (!businessDate) return void problems.push({ row, reason: `Business date "${date}" is not a date` });
    const transactionId = cell(r, 'transactionId');
    if (!transactionId) return void problems.push({ row, reason: 'No transaction id' });
    const amount = parseCents(cell(r, 'amount'));
    if (amount === null) return void problems.push({ row, reason: `Amount "${cell(r, 'amount')}" is not an amount` });
    const feeText = cell(r, 'fee');
    const fee = feeText === '' ? 0 : parseCents(feeText);
    if (fee === null) return void problems.push({ row, reason: `Fee "${feeText}" is not an amount` });
    const kind: 'sale' | 'refund' = /refund|return|credit|void/i.test(cell(r, 'type')) || amount < 0 ? 'refund' : 'sale';
    const time = cell(r, 'time');
    const at = (time && whatnotDate(time.includes('-') || time.includes('/') ? time : `${businessDate} ${time}`)) || `${businessDate}T12:00:00.000Z`;
    const batchId = cell(r, 'batchId') || `north-${businessDate}`;
    let b = batches.get(batchId);
    // One batch is one business day. A batch id seen again on another day would be reported under the wrong day.
    if (b && b.businessDate !== businessDate) return void problems.push({ row, reason: `Batch ${batchId} is on ${b.businessDate} and also on ${businessDate}` });
    if (!b) {
      b = { batchId, businessDate, depositDate: cell(r, 'depositDate') || undefined, count: 0, grossCents: 0, feeCents: 0, netCents: 0, transactions: [] };
      batches.set(batchId, b);
    }
    const signed = kind === 'refund' ? -Math.abs(amount) : amount;
    b.transactions.push({ transactionId, kind, amountCents: signed, feeCents: Math.abs(fee), at, reference: cell(r, 'reference') || undefined });
    b.count += 1;
    b.grossCents += signed;
    b.feeCents += Math.abs(fee);
    b.netCents = b.grossCents - b.feeCents;
  });
  return { batches: [...batches.values()], problems };
}

/** Refuse a report with problems: a reconciliation on a half-read file would be wrong in a way nobody sees. */
export function readNorthSettlement(text: string): SettlementBatch[] {
  const r = parseNorthSettlement(text);
  if (r.problems.length) throw new LedgerError('invalid', `The North report has ${r.problems.length} bad row${r.problems.length === 1 ? '' : 's'}: ${r.problems.map((p) => `row ${p.row}: ${p.reason}`).join('; ')}`);
  return r.batches;
}

/**
 * A made-up North report built from the ledger's own card days, so the demo can show a balanced match before North
 * sends a real one. Fees are a sample 2.9% + 30¢. Never use it as the shop's records.
 */
export function sampleNorthReport(s: LedgerState, dates: string[]): string {
  const csvMoney = (c: number) => `"${c < 0 ? `(${fmt(-c)})` : fmt(c)}"`;
  const rows = ['Batch ID,Business Date,Deposit Date,Transaction ID,Transaction Type,Amount,Fee,Transaction Time,Invoice'];
  let n = 0;
  for (const date of dates) {
    for (const t of ledgerCardTxns(s, date)) {
      n += 1;
      const fee = t.kind === 'sale' ? Math.round(t.amountCents * 0.029) + 30 : 0;
      const id = t.transactionId ?? `SAMPLE-${String(n).padStart(4, '0')}`;
      rows.push([`SAMPLE-${date.replace(/-/g, '')}`, date, '', id, t.kind === 'sale' ? 'Sale' : 'Refund', csvMoney(t.amountCents), csvMoney(fee), t.at, `"${t.ref}"`].join(','));
    }
  }
  return rows.join('\n') + '\n';
}
