// Sales tax: the shop's rate, the tax on a sale, and what to put on the state return.
// PA's Department of Revenue lists 6% state plus 1% Allegheny County. The shop's
// accountant confirms the rate and what is taxed before it goes live.
import { fmt, log, orderSubtotal, taxOn, taxRateBps } from './ledger';
import { LedgerError, type Channel, type LedgerState, type TaxPolicy } from './types';

const clone = <T>(v: T): T => structuredClone(v);

export function saveTax(state: LedgerState, patch: Partial<TaxPolicy>, at: string): LedgerState {
  const next: TaxPolicy = { ...state.policies.tax, ...patch };
  if (next.parts.length === 0) throw new LedgerError('invalid', 'Add at least one tax rate');
  for (const p of next.parts) {
    if (!p.name.trim()) throw new LedgerError('invalid', 'Each tax rate needs a name');
    if (!Number.isInteger(p.bps) || p.bps < 0 || p.bps > 2000) throw new LedgerError('invalid', `The ${p.name} rate should be between 0% and 20%`);
  }
  const s = clone(state);
  s.policies.tax = next;
  const pct = (next.parts.reduce((n, p) => n + p.bps, 0) / 100).toFixed(2).replace(/\.?0+$/, '');
  log(s, at, next.setUp ? `Sales tax set to ${pct}% (${next.parts.map((p) => `${p.name} ${(p.bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`).join(', ')})` : 'Sales tax turned off');
  return s;
}

/** The tax a sale would get before it's rung up, so the counter can show it. */
export function taxPreview(s: LedgerState, input: { channel: Channel; subtotalCents: number; shippingCents?: number; exempt?: boolean }): { bps: number; taxCents: number } {
  const t = s.policies.tax;
  const bps = taxRateBps(s);
  if (!bps || input.exempt || input.channel === 'whatnot' || (input.channel === 'web' && !t.webOrders)) return { bps: 0, taxCents: 0 };
  return { bps, taxCents: taxOn(input.subtotalCents + (t.onShipping ? input.shippingCents ?? 0 : 0), bps) };
}

export function pctLabel(bps: number): string {
  return `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
}

export interface TaxReport {
  /** Sales Depot charged tax on, after returns, shipping included where taxed. */
  taxableCents: number;
  taxCents: number;
  /** The tax split by rate, such as state and county. */
  byPart: { name: string; bps: number; cents: number }[];
  /** Counter and website sales with no tax, with the reason. */
  exempt: { number: string; at: string; cents: number; reason: string }[];
  exemptCents: number;
  /** Website orders taken while website tax was off. */
  untaxedWebCents: number;
  /** Whatnot collects and pays the tax on its own sales. */
  marketplaceCents: number;
  /** Items the shop marked as not taxed, such as event entries. */
  nonTaxableCents: number;
  taxBackCents: number;
  orders: number;
}

/**
 * What the shop collected between two times, for the PA sales tax return.
 * Returns in the window take their tax back out.
 */
export function taxReport(s: LedgerState, from: string, to: string): TaxReport {
  const inRange = (t?: string) => !!t && t >= from && t < to;
  const out: TaxReport = { taxableCents: 0, taxCents: 0, byPart: [], exempt: [], exemptCents: 0, untaxedWebCents: 0, marketplaceCents: 0, nonTaxableCents: 0, taxBackCents: 0, orders: 0 };
  // Tax by rate, in the order the shop listed them.
  const byBps = new Map<number, number>();
  for (const o of Object.values(s.orders)) {
    if (o.status !== 'paid' || !inRange(o.paidAt)) continue;
    const sub = orderSubtotal(o);
    const untaxedItems = o.lines.filter((l) => s.products[l.productId]?.noTax).reduce((n, l) => n + l.unitPriceCents * l.qty - l.discountCents, 0);
    if (o.channel === 'whatnot') {
      out.marketplaceCents += sub;
      continue;
    }
    if (o.taxCents && o.taxBps) {
      out.orders += 1;
      out.taxCents += o.taxCents;
      out.taxableCents += sub - untaxedItems + (s.policies.tax.onShipping ? o.shippingChargedCents : 0);
      out.nonTaxableCents += untaxedItems;
      byBps.set(o.taxBps, (byBps.get(o.taxBps) ?? 0) + o.taxCents);
    } else if (o.taxExempt) {
      out.exempt.push({ number: o.number, at: o.paidAt!, cents: sub, reason: o.taxExempt });
      out.exemptCents += sub;
    } else if (untaxedItems === sub) out.nonTaxableCents += sub;
    else if (o.channel === 'web') out.untaxedWebCents += sub;
  }
  for (const r of Object.values(s.returns)) {
    if (!inRange(r.at)) continue;
    const o = s.orders[r.orderId];
    if (!o?.taxBps) continue;
    for (const l of r.lines) {
      if (!l.taxRefundCents) continue;
      out.taxBackCents += l.taxRefundCents;
      out.taxCents -= l.taxRefundCents;
      out.taxableCents -= l.refundCents;
      byBps.set(o.taxBps, (byBps.get(o.taxBps) ?? 0) - l.taxRefundCents);
    }
  }
  // Split each rate's tax across its parts. The last part takes the rounding, so the parts add up.
  const parts = s.policies.tax.parts;
  const total = parts.reduce((n, p) => n + p.bps, 0);
  const cents = parts.map(() => 0);
  for (const [bps, c] of byBps) {
    let left = c;
    parts.forEach((p, i) => {
      const share = i === parts.length - 1 ? left : Math.round((c * p.bps) / (total || bps));
      cents[i] += share;
      left -= share;
    });
  }
  out.byPart = parts.map((p, i) => ({ name: p.name, bps: p.bps, cents: cents[i] }));
  return out;
}

/** One line for the history or a report: "$7.00 tax at 7%". */
export function taxLine(cents: number, bps: number): string {
  return `${fmt(cents)} tax at ${pctLabel(bps)}`;
}
