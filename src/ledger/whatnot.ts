// Whatnot show sales from Whatnot's order export (BACKLOG 30). Read the file into a preview with every problem
// listed, then import it: one Depot order per Whatnot order, drawn from the stock held for the show, paid by Whatnot.
// Importing the same file again does nothing (each order's externalId is `whatnot:<order id>`).
//
// The column names are a best guess until the shop sends a real export (BACKLOG 57). Add the real names to
// WHATNOT_COLUMNS; nothing else should need to change. Assumed: one row per item line, "sold price" is the total
// for that row, fees and shipping are per row.
import { findColumns, parseCents, readCsv } from './csv';
import { createOrder, orderTotal, recordPayment, stockOf } from './ledger';
import { shopTimeToIso } from './shopTime';
import { LedgerError, type LedgerState } from './types';
import { forTrial } from './clone';

export const WHATNOT_COLUMNS = {
  orderId: ['order id', 'order number', 'order #', 'order_id', 'order'],
  date: ['order date', 'date', 'placed at', 'created at', 'sold at', 'order placed'],
  sku: ['sku', 'seller sku', 'listing sku', 'product sku', 'custom sku'],
  title: ['product name', 'title', 'listing title', 'item', 'item name', 'product'],
  qty: ['quantity', 'qty', 'units'],
  price: ['sold price', 'sale price', 'item price', 'price', 'subtotal'],
  shippingPaid: ['shipping paid', 'buyer shipping', 'shipping charged', 'shipping'],
  commission: ['commission', 'commission fee', 'whatnot fee', 'seller fee'],
  processing: ['payment processing fee', 'processing fee', 'payment fee'],
  label: ['shipping label', 'label cost', 'shipping label cost', 'postage'],
  status: ['status', 'order status'],
  buyer: ['buyer', 'buyer username', 'username'],
} as const;

type Field = keyof typeof WHATNOT_COLUMNS;
const REQUIRED: Field[] = ['orderId', 'date', 'price'];

export interface WhatnotLine {
  productId: string;
  qty: number;
  /** What the buyer paid for this line, before shipping. */
  totalCents: number;
}

export interface WhatnotSale {
  orderId: string;
  at: string;
  buyer?: string;
  lines: WhatnotLine[];
  shippingPaidCents: number;
  labelCents: number;
  /** Whatnot's commission plus its payment processing fee. */
  feeCents: number;
  /** File rows this sale came from (1-based, header is row 1). */
  rows: number[];
}

export interface WhatnotPreview {
  fileName: string;
  showId: string;
  sales: WhatnotSale[];
  /** Rows left out on purpose: cancelled or refunded. */
  skipped: { row: number; reason: string }[];
  /** Rows that stop the import until fixed. */
  problems: { row: number; reason: string }[];
  /** Fine to import, worth a look: more sold than was held, so the rest came off the shelf. */
  warnings: string[];
  /** Whatnot orders already in the ledger; importing skips them. */
  repeats: string[];
  totals: { orders: number; units: number; salesCents: number; feesCents: number; shippingPaidCents: number; labelCents: number; payoutCents: number };
}

export const whatnotExternalId = (orderId: string) => `whatnot:${orderId}`;

/** A Whatnot date to an ISO timestamp. Dates without a zone are shop time (America/New_York). */
export function whatnotDate(text: string): string | null {
  const t = text.trim();
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(t)) {
    const ms = Date.parse(t);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  let parts: number[] | null = m ? [+m[1], +m[2], +m[3], +(m[4] ?? 12), +(m[5] ?? 0), +(m[6] ?? 0)] : null;
  if (!parts) {
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i.exec(t);
    if (m) {
      let h = +(m[4] ?? 12);
      if (m[7]) h = (h % 12) + (m[7].toUpperCase() === 'PM' ? 12 : 0);
      parts = [+m[3], +m[1], +m[2], h, +(m[5] ?? 0), +(m[6] ?? 0)];
    }
  }
  if (!parts) return null;
  const [y, mo, d, h, mi, se] = parts;
  return shopTimeToIso(y, mo, d, h, mi, se);
}

/** Read a Whatnot export for one show. Nothing changes until importWhatnot. */
export function previewWhatnot(state: LedgerState, showId: string, text: string, fileName: string): WhatnotPreview {
  const show = state.shows[showId];
  if (!show) throw new LedgerError('not_found', `No show ${showId}`);
  const rows = readCsv(text);
  const empty: WhatnotPreview = { fileName, showId, sales: [], skipped: [], problems: [], warnings: [], repeats: [], totals: { orders: 0, units: 0, salesCents: 0, feesCents: 0, shippingPaidCents: 0, labelCents: 0, payoutCents: 0 } };
  if (rows.length < 2) return { ...empty, problems: [{ row: 1, reason: 'The file has no orders in it' }] };
  const { cols, missing } = findColumns(rows[0], WHATNOT_COLUMNS, REQUIRED);
  if (cols.sku === undefined && cols.title === undefined) missing.push('sku');
  if (missing.length) return { ...empty, problems: [{ row: 1, reason: `Missing columns: ${missing.join(', ')}. Is this Whatnot's order export?` }] };

  const bySku = new Map(Object.values(state.products).map((p) => [p.sku.trim().toLowerCase(), p.id]));
  const byName = new Map(Object.values(state.products).map((p) => [p.name.trim().toLowerCase(), p.id]));
  const out: WhatnotPreview = { ...empty, sales: [], skipped: [], problems: [], warnings: [], repeats: [] };
  const sales = new Map<string, WhatnotSale>();
  const cell = (r: string[], f: Field) => (cols[f] === undefined ? '' : (r[cols[f]!] ?? ''));
  // A blank optional fee is zero. A blank sold price is a problem: a $0 sale would take the card off the shelf for nothing.
  const money = (r: string[], f: Field, row: number, what: string, required = false): number | null => {
    const raw = cell(r, f).trim();
    if (required && raw === '') {
      out.problems.push({ row, reason: `${what} is blank` });
      return null;
    }
    if (cols[f] === undefined || raw === '') return 0;
    const c = parseCents(raw);
    if (c === null) out.problems.push({ row, reason: `${what} "${raw}" is not an amount` });
    return c;
  };

  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    const orderId = cell(r, 'orderId');
    if (!orderId) return void out.problems.push({ row, reason: 'No order id' });
    const status = cell(r, 'status');
    if (/cancel|refund|void|declin/i.test(status)) return void out.skipped.push({ row, reason: `Order ${orderId} is ${status.toLowerCase()}` });
    if (state.seenExternalIds[whatnotExternalId(orderId)]) {
      if (!out.repeats.includes(orderId)) out.repeats.push(orderId);
      return;
    }
    const at = whatnotDate(cell(r, 'date'));
    if (!at) return void out.problems.push({ row, reason: `Date "${cell(r, 'date')}" is not a date` });
    const qtyText = cell(r, 'qty') || '1';
    const qty = /^\d+$/.test(qtyText) ? Number(qtyText) : NaN;
    if (!(qty >= 1)) return void out.problems.push({ row, reason: `Quantity "${qtyText}" must be a whole number of at least 1` });
    const sku = cell(r, 'sku').toLowerCase();
    const title = cell(r, 'title').toLowerCase();
    // A SKU that doesn't match is a problem, never a guess by name. Names are used only when the row has no SKU.
    const productId = sku ? bySku.get(sku) : title ? byName.get(title) : undefined;
    if (!productId) return void out.problems.push({ row, reason: sku ? `No Depot item with SKU "${cell(r, 'sku')}"` : `No Depot item named "${cell(r, 'title')}" (the row has no SKU)` });
    const price = money(r, 'price', row, 'Sold price', true);
    const ship = money(r, 'shippingPaid', row, 'Shipping paid');
    const commission = money(r, 'commission', row, 'Commission');
    const processing = money(r, 'processing', row, 'Processing fee');
    const label = money(r, 'label', row, 'Label cost');
    if (price === null || ship === null || commission === null || processing === null || label === null) return;
    if (price < 0) return void out.problems.push({ row, reason: 'Sold price is below zero' });
    let sale = sales.get(orderId);
    if (!sale) {
      sale = { orderId, at, buyer: cell(r, 'buyer') || undefined, lines: [], shippingPaidCents: 0, labelCents: 0, feeCents: 0, rows: [] };
      sales.set(orderId, sale);
    }
    sale.lines.push({ productId, qty, totalCents: price });
    sale.shippingPaidCents += ship;
    sale.labelCents += Math.abs(label);
    sale.feeCents += Math.abs(commission) + Math.abs(processing);
    sale.rows.push(row);
  });

  out.sales = [...sales.values()].sort((a, b) => a.at.localeCompare(b.at) || a.orderId.localeCompare(b.orderId));
  // Dry run on a copy: every rule the real import will hit, reported per order.
  if (out.problems.length === 0) {
    let s = forTrial(state);
    for (const sale of out.sales) {
      try {
        s = applySale(s, showId, sale);
      } catch (e) {
        out.problems.push({ row: sale.rows[0], reason: `Order ${sale.orderId}: ${e instanceof Error ? e.message : String(e)}` });
      }
    }
  }
  const held = new Map<string, number>();
  for (const [pid, n] of Object.entries(show.reservations)) held.set(pid, n);
  const sold = new Map<string, number>();
  for (const sale of out.sales) for (const l of sale.lines) sold.set(l.productId, (sold.get(l.productId) ?? 0) + l.qty);
  for (const [pid, n] of sold) {
    const heldNow = Object.values(state.batches).filter((b) => b.productId === pid).reduce((m, b) => m + (state.stock[b.id].reserved[showId] ?? 0), 0);
    if (n > heldNow) out.warnings.push(`${state.products[pid].name}: ${n} sold, ${heldNow} held for the show; ${n - heldNow} come off the shelf (${stockOf(state, pid).available} there now)`);
  }
  const t = out.totals;
  for (const sale of out.sales) {
    t.orders += 1;
    t.units += sale.lines.reduce((n, l) => n + l.qty, 0);
    t.salesCents += sale.lines.reduce((n, l) => n + l.totalCents, 0);
    t.feesCents += sale.feeCents;
    t.shippingPaidCents += sale.shippingPaidCents;
    t.labelCents += sale.labelCents;
  }
  t.payoutCents = t.salesCents + t.shippingPaidCents - t.feesCents - t.labelCents;
  return out;
}

/** Whole-cent unit price for a line total, with any odd cent as a discount so the line adds up exactly. */
function linePrice(l: WhatnotLine): { unitPriceCents: number; discountCents: number } {
  const unit = Math.ceil(l.totalCents / l.qty);
  return { unitPriceCents: unit, discountCents: unit * l.qty - l.totalCents };
}

function applySale(state: LedgerState, showId: string, sale: WhatnotSale): LedgerState {
  const r = createOrder(state, {
    channel: 'whatnot',
    showId,
    externalId: whatnotExternalId(sale.orderId),
    at: sale.at,
    customerName: sale.buyer,
    lines: sale.lines.map((l) => ({ productId: l.productId, qty: l.qty, ...linePrice(l) })),
    shippingChargedCents: sale.shippingPaidCents,
    shippingCostCents: sale.labelCents,
    channelFeeCents: sale.feeCents,
    note: `Whatnot order ${sale.orderId}`,
  });
  if (r.duplicate) return r.state;
  const o = r.state.orders[r.orderId];
  return recordPayment(r.state, r.orderId, { processor: 'whatnot', transactionId: whatnotExternalId(sale.orderId), amountCents: orderTotal(o), tipCents: 0, feeCents: 0, at: sale.at });
}

/** Import a previewed file. All or nothing: refused while the preview lists any problem. */
export function importWhatnot(state: LedgerState, preview: Pick<WhatnotPreview, 'showId' | 'sales' | 'problems'>): { state: LedgerState; imported: number } {
  if (preview.problems.length) throw new LedgerError('invalid', `Fix the ${preview.problems.length} problem${preview.problems.length === 1 ? '' : 's'} in the file first`);
  let s = state;
  let imported = 0;
  for (const sale of preview.sales) {
    if (s.seenExternalIds[whatnotExternalId(sale.orderId)]) continue;
    s = applySale(s, preview.showId, sale);
    imported += 1;
  }
  return { state: s, imported };
}
