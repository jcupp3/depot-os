// Singles and slabs: market prices (comps), reprice checks, grading upside and buying cards over the counter.
// Prices come from a price source. In the demo that is sample data; see pricing.ts for the real sources.

import { addProduct, log, receiveBatch, stockOf } from './ledger';
import { CardInfo, Comps, Condition, LedgerError, LedgerState, ProductKind } from './types';

const clone = <T>(v: T): T => structuredClone(v);

export const CONDITIONS: [Condition, string, number][] = [
  ['NM', 'Near mint', 1],
  ['LP', 'Lightly played', 0.85],
  ['MP', 'Moderately played', 0.7],
  ['HP', 'Heavily played', 0.5],
  ['DMG', 'Damaged', 0.3],
];
const FACTOR: Record<Condition, number> = Object.fromEntries(CONDITIONS.map(([c, , f]) => [c, f])) as Record<Condition, number>;

/** Sample grading cost per card (PSA value tier) used for the grading-upside check. */
export const GRADING_FEE_CENTS = 2499;

export function gradeLabel(c: CardInfo | undefined): string {
  if (!c) return '';
  if (c.grader) return `${c.grader} ${c.grade ?? ''}`.trim();
  return `Raw ${c.condition ?? 'NM'}`;
}

/** What this exact copy is worth on the market: raw price scaled for condition, or the price for its grade. */
export function marketFor(s: LedgerState, productId: string): number | undefined {
  const p = s.products[productId];
  const c = s.comps?.[productId];
  if (!p || !c) return undefined;
  if (p.card?.grader) {
    if (p.card.grade === '10') return c.psa10Cents;
    if (p.card.grade === '9') return c.psa9Cents;
    return undefined;
  }
  if (c.rawCents === undefined) return undefined;
  return Math.round(c.rawCents * FACTOR[p.card?.condition ?? 'NM']);
}

export function setComps(state: LedgerState, productId: string, comps: Comps, at: string): LedgerState {
  if (!state.products[productId]) throw new LedgerError('not_found', 'No such card');
  const s = clone(state);
  s.comps[productId] = comps;
  log(s, at, `Updated market prices for ${s.products[productId].name} (${comps.source})`);
  return s;
}

export interface PriceGap {
  productId: string;
  shelfCents: number;
  marketCents: number;
  /** Positive when the shelf price is above market. */
  pct: number;
}

/** Singles in stock whose shelf price is more than `threshold` away from market. */
export function priceGaps(s: LedgerState, threshold = 0.15): PriceGap[] {
  const out: PriceGap[] = [];
  for (const p of Object.values(s.products)) {
    if (p.kind === 'sealed' || !p.active) continue;
    const st = stockOf(s, p.id);
    if (st.available + st.reserved + st.held === 0) continue;
    const m = marketFor(s, p.id);
    if (!m) continue;
    const pct = (p.shelfPriceCents - m) / m;
    if (Math.abs(pct) > threshold) out.push({ productId: p.id, shelfCents: p.shelfPriceCents, marketCents: m, pct });
  }
  return out.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
}

/** Raw cards in stock where a PSA 10 would clear the raw price plus grading by a wide margin. */
export function gradingUpside(s: LedgerState, productId: string): number | undefined {
  const p = s.products[productId];
  const c = s.comps?.[productId];
  if (!p || p.kind !== 'raw' || !c?.psa10Cents || !c.rawCents) return undefined;
  if ((p.card?.condition ?? 'NM') !== 'NM') return undefined;
  return c.psa10Cents - c.rawCents - GRADING_FEE_CENTS;
}

export interface Offer {
  cashCents: number;
  creditCents: number;
}

/** Buy-list offer: cash or a higher store-credit number, as a share of market. Shop sets the rates. */
export function buyOffer(marketCents: number, cashPct = 60, creditPct = 75): Offer {
  const round = (n: number) => Math.round(n / 100) * 100;
  return { cashCents: round((marketCents * cashPct) / 100), creditCents: round((marketCents * creditPct) / 100) };
}

export interface BuyCardInput {
  card: CardInfo;
  kind: Exclude<ProductKind, 'sealed'>;
  category: string;
  shelfPriceCents: number;
  paidCents: number;
  pay: 'cash' | 'credit';
  customerId?: string;
  comps?: Comps;
  at: string;
}

/**
 * Buy a card from a customer. It becomes a one-of-one product with its own batch at the price paid,
 * so profit on it is exact. Store credit goes on the customer's account.
 */
export function buyCard(state: LedgerState, input: BuyCardInput): { state: LedgerState; productId: string } {
  if (!Number.isInteger(input.paidCents) || input.paidCents < 0) throw new LedgerError('invalid', 'Price paid must be whole cents');
  if (input.pay === 'credit' && !input.customerId) throw new LedgerError('invalid', 'Store credit needs a customer');
  if (input.customerId && !state.customers[input.customerId]) throw new LedgerError('not_found', 'No such customer');
  const c = input.card;
  const label = c.grader ? `${c.grader} ${c.grade}` : `raw, ${c.condition ?? 'NM'}`;
  const name = `${c.name} ${c.number} · ${c.set} (${label})`;
  const sku = `BUY-${(state.seq + 1).toString(36).toUpperCase().padStart(4, '0')}`;
  let r = addProduct(state, { sku, name, category: input.category, kind: input.kind, shelfPriceCents: input.shelfPriceCents, card: c, description: 'Bought in store. Exact card shown.', at: input.at });
  let s = r.state;
  const seller = input.customerId ? s.customers[input.customerId].name : 'walk-in';
  s = receiveBatch(s, { productId: r.productId, qty: 1, unitCostCents: input.paidCents, at: input.at, supplier: `Bought from ${seller}`, reference: input.pay === 'credit' ? 'store credit' : 'cash' }).state;
  s = clone(s);
  if (input.comps) s.comps[r.productId] = input.comps;
  if (input.pay === 'credit' && input.customerId) {
    s.customers[input.customerId].creditCents += input.paidCents;
    (s.creditLog ??= []).push({ at: input.at, customerId: input.customerId, cents: input.paidCents, reason: `bought ${name}`, kind: 'buy' });
  }
  log(s, input.at, `Bought ${name} from ${seller} for ${(input.paidCents / 100).toFixed(2)} ${input.pay === 'credit' ? 'in store credit' : 'cash'}`);
  return { state: s, productId: r.productId };
}

/** Save fresh prices for several cards at once (from a refresh). */
export function applyComps(state: LedgerState, updated: Record<string, Comps>, at: string): LedgerState {
  const ids = Object.keys(updated).filter((id) => state.products[id]);
  if (ids.length === 0) return state;
  const s = clone(state);
  for (const id of ids) s.comps[id] = updated[id];
  log(s, at, `Refreshed market prices for ${ids.length} card${ids.length === 1 ? '' : 's'}`);
  return s;
}
