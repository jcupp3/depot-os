// Buying collections and bulk: one lot with a total price, hits as their own cards, bulk as counts per tier.
// The price paid is split onto what came in by the shop's chosen method, to the cent, so FIFO profit stays exact.
import { addProduct, findBySkuOrUpc, log, nextId, receiveBatch } from './ledger';
import { bulkTierOffer } from './trades';
import { BulkTier, BuyLot, BuyRates, Condition, CostMethod, LedgerError, LedgerState, LotBulk, LotHit } from './types';

const clone = <T>(v: T): T => structuredClone(v);

export const COST_METHOD_LABEL: Record<CostMethod, string> = {
  market_value: 'Split by market value (hits and bulk share the price by what they sell for)',
  fixed_bulk: 'Bulk at its buy rate, the rest on the hits',
  zero_bulk: 'Bulk at zero cost, the whole price on the hits',
};

function lot(s: LedgerState, id: string): BuyLot {
  const l = s.buyLots[id];
  if (!l) throw new LedgerError('not_found', 'No such buy');
  return l;
}

// ---------------------------------------------------------------- settings

export function saveRates(state: LedgerState, patch: Partial<Pick<BuyRates, 'hitLineCents' | 'hitCashPct' | 'hitCreditPct' | 'costMethod'>>, at: string): LedgerState {
  for (const k of ['hitCashPct', 'hitCreditPct'] as const) {
    const v = patch[k];
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) throw new LedgerError('invalid', 'Percent must be 0 to 100');
  }
  if (patch.hitLineCents != null && (!Number.isInteger(patch.hitLineCents) || patch.hitLineCents < 0)) throw new LedgerError('invalid', 'Hit line must be whole cents');
  const s = clone(state);
  Object.assign(s.buyRates, patch, { sample: false, updatedAt: at });
  log(s, at, 'Updated buy rates');
  return s;
}

export function saveTier(state: LedgerState, tier: Omit<BulkTier, 'id'> & { id?: string }, at: string): { state: LedgerState; tierId: string } {
  if (!tier.label.trim() || !tier.game.trim()) throw new LedgerError('invalid', 'A tier needs a game and a name');
  for (const v of [tier.cashCents, tier.creditCents, tier.binPriceCents]) if (!Number.isInteger(v) || v < 0) throw new LedgerError('invalid', 'Rates must be whole cents');
  const s = clone(state);
  const id = tier.id && s.buyRates.tiers[tier.id] ? tier.id : nextId(s, 'tier');
  s.buyRates.tiers[id] = { ...tier, id, label: tier.label.trim(), game: tier.game.trim() };
  s.buyRates.sample = false;
  s.buyRates.updatedAt = at;
  log(s, at, `Saved bulk tier ${tier.game} ${tier.label}`);
  return { state: s, tierId: id };
}

// ---------------------------------------------------------------- lots

export function createLot(state: LedgerState, input: { seller?: string; customerId?: string; payout: 'cash' | 'credit'; at: string }): { state: LedgerState; lotId: string } {
  if (input.customerId && !state.customers[input.customerId]) throw new LedgerError('not_found', 'No such customer');
  const s = clone(state);
  const id = nextId(s, 'lot');
  const n = Object.keys(s.buyLots).length + 1001;
  s.buyLots[id] = {
    id,
    number: `BL-${n}`,
    createdAt: input.at,
    seller: input.customerId ? s.customers[input.customerId].name : input.seller?.trim() || 'Walk-in',
    customerId: input.customerId,
    payout: input.payout,
    hits: [],
    bulk: [],
    status: 'draft',
  };
  return { state: s, lotId: id };
}

export type LotPatch = Partial<Pick<BuyLot, 'hits' | 'bulk' | 'paidCents' | 'payout' | 'seller' | 'customerId' | 'note'>>;

export function updateLot(state: LedgerState, lotId: string, patch: LotPatch): LedgerState {
  const cur = lot(state, lotId);
  if (cur.status !== 'draft') throw new LedgerError('bad_state', `${cur.number} is already received`);
  if (patch.paidCents != null && (!Number.isInteger(patch.paidCents) || patch.paidCents < 0)) throw new LedgerError('invalid', 'Price paid must be whole cents');
  for (const h of patch.hits ?? []) {
    if (!h.name.trim()) throw new LedgerError('invalid', 'Every hit needs a card name');
    if (!Number.isInteger(h.qty) || h.qty < 1) throw new LedgerError('invalid', `${h.name}: quantity must be 1 or more`);
    if (!Number.isInteger(h.marketCents) || h.marketCents < 0) throw new LedgerError('invalid', `${h.name}: market value must be whole cents`);
  }
  for (const b of patch.bulk ?? []) {
    if (!state.buyRates.tiers[b.tierId]) throw new LedgerError('not_found', 'No such bulk tier');
    if (!Number.isInteger(b.count) || b.count < 0) throw new LedgerError('invalid', 'Bulk counts must be whole numbers');
  }
  if (patch.customerId && !state.customers[patch.customerId]) throw new LedgerError('not_found', 'No such customer');
  const s = clone(state);
  const l = s.buyLots[lotId];
  Object.assign(l, patch);
  if (patch.bulk) l.bulk = patch.bulk.filter((b) => b.count > 0);
  if (patch.customerId) l.seller = s.customers[patch.customerId].name;
  return s;
}

export function deleteDraft(state: LedgerState, lotId: string): LedgerState {
  if (lot(state, lotId).status !== 'draft') throw new LedgerError('bad_state', 'Only a draft can be thrown out');
  const s = clone(state);
  delete s.buyLots[lotId];
  for (const t of Object.values(s.trades)) if (t.lotId === lotId) delete t.lotId;
  return s;
}

/**
 * Open a buy at the counter from a trade-in request sent on the website.
 * Raw cards become hits at the price on file (0 when there is none, for staff to fill in), bulk counts carry over.
 * Graded cards are listed in the note: buy those one at a time with Buy a card, since each slab has its own cert.
 */
export function tradeToLot(state: LedgerState, tradeId: string, at: string): { state: LedgerState; lotId: string } {
  const t = state.trades[tradeId];
  if (!t) throw new LedgerError('not_found', 'No such trade-in request');
  if (t.status === 'bought' || t.status === 'declined') throw new LedgerError('bad_state', `${t.number} is already closed`);
  if (t.lotId && state.buyLots[t.lotId]) return { state, lotId: t.lotId };
  const known = (x: string) => state.buyRates.tiers[x];
  const c = createLot(state, { seller: t.name, customerId: t.customerId, payout: t.customerId ? 'credit' : 'cash', at });
  const hits: LotHit[] = t.cards
    .filter((x) => !x.card.grader)
    .map((x) => ({
      name: x.card.name,
      game: x.card.game,
      set: x.card.set || 'Unknown set',
      number: x.card.number,
      condition: x.card.condition ?? 'NM',
      qty: x.qty,
      marketCents: x.estimate?.marketCents ?? 0,
      marketSource: x.estimate ? `Price on file at request ${t.number}` : 'Staff',
    }));
  const slabs = t.cards.filter((x) => x.card.grader).map((x) => `${x.qty > 1 ? `${x.qty} × ` : ''}${x.card.name} ${x.card.grader} ${x.card.grade}`);
  let s = updateLot(c.state, c.lotId, {
    hits,
    bulk: (t.bulk ?? []).filter((b) => known(b.tierId)),
    note: [`From website request ${t.number}. Counts are the customer's, so count again.`, slabs.length ? `Slabs to buy one at a time: ${slabs.join(', ')}.` : ''].filter(Boolean).join(' '),
  });
  s = clone(s);
  s.trades[tradeId].lotId = c.lotId;
  if (s.trades[tradeId].status === 'new') s.trades[tradeId].status = 'seen';
  log(s, at, `Opened ${s.buyLots[c.lotId].number} from trade-in ${t.number}`);
  return { state: s, lotId: c.lotId };
}

// ---------------------------------------------------------------- offer

export interface LotOffer {
  hits: { offerCents: number; belowLine: boolean }[];
  bulk: { offerCents: number }[];
  hitsCents: number;
  bulkCents: number;
  totalCents: number;
  hitMarketCents: number;
  bulkCards: number;
}

const tierOffer = bulkTierOffer;

/** What to offer for a lot at the shop's buy rates. Hits under the hit line are flagged so staff can move them to bulk. */
export function lotOffer(r: BuyRates, l: Pick<BuyLot, 'hits' | 'bulk' | 'payout'>): LotOffer {
  const pct = l.payout === 'cash' ? r.hitCashPct : r.hitCreditPct;
  const hits = l.hits.map((h) => ({ offerCents: Math.round(h.marketCents * h.qty * (pct / 100)), belowLine: h.marketCents < r.hitLineCents }));
  const bulk = l.bulk.map((b) => ({ offerCents: r.tiers[b.tierId] ? tierOffer(r.tiers[b.tierId], b.count, l.payout) : 0 }));
  const hitsCents = hits.reduce((n, x) => n + x.offerCents, 0);
  const bulkCents = bulk.reduce((n, x) => n + x.offerCents, 0);
  return {
    hits,
    bulk,
    hitsCents,
    bulkCents,
    totalCents: hitsCents + bulkCents,
    hitMarketCents: l.hits.reduce((n, h) => n + h.marketCents * h.qty, 0),
    bulkCards: l.bulk.reduce((n, b) => n + b.count, 0),
  };
}

// ---------------------------------------------------------------- cost split

/** Split `total` cents by weight, to the cent (largest remainder). Equal shares if every weight is zero. */
export function allocate(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const w = weights.every((x) => x <= 0) ? weights.map(() => 1) : weights.map((x) => Math.max(0, x));
  const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (total * x) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]] += 1;
  return out;
}

/** The share of the price paid that lands on each hit line and each bulk line. Always adds up to `paid`. */
export function splitCost(r: BuyRates, l: Pick<BuyLot, 'hits' | 'bulk' | 'payout'>, paid: number, method: CostMethod): { hits: number[]; bulk: number[]; note?: string } {
  const hitW = l.hits.map((h) => h.marketCents * h.qty);
  const bulkW = l.bulk.map((b) => (r.tiers[b.tierId]?.binPriceCents ?? 0) * b.count);
  const byValue = () => {
    const all = allocate(paid, [...hitW, ...bulkW]);
    return { hits: all.slice(0, hitW.length), bulk: all.slice(hitW.length) };
  };
  if (method === 'market_value' || l.hits.length === 0 || l.bulk.length === 0) {
    const note = method !== 'market_value' && (l.hits.length === 0 || l.bulk.length === 0) ? 'Only one kind of card in this lot, so the price is split by market value.' : undefined;
    return { ...byValue(), note };
  }
  if (method === 'zero_bulk') return { hits: allocate(paid, hitW), bulk: l.bulk.map(() => 0) };
  // fixed_bulk: bulk at its buy rate (capped at the price paid), the rest on the hits by value.
  const fixed = lotOffer(r, l).bulk.map((x) => x.offerCents);
  const fixedTotal = Math.min(paid, fixed.reduce((a, b) => a + b, 0));
  const bulk = allocate(fixedTotal, fixed);
  return { hits: allocate(paid - fixedTotal, hitW), bulk };
}

/** Batches that carry a line's exact total cost in whole cents: some units a cent higher, the rest a cent lower. */
export function exactBatches(totalCents: number, qty: number): { qty: number; unitCostCents: number }[] {
  const base = Math.floor(totalCents / qty);
  const extra = totalCents - base * qty;
  return [
    { qty: extra, unitCostCents: base + 1 },
    { qty: qty - extra, unitCostCents: base },
  ].filter((x) => x.qty > 0);
}

// ---------------------------------------------------------------- receive

const bulkSku = (tierId: string) => `BULK-${tierId.toUpperCase()}`;

/** Take the lot in: each hit becomes a card on the shelf, bulk goes into its tier's bin, cost lands on each, and the seller is paid. */
export function receiveLot(state: LedgerState, lotId: string, at: string): LedgerState {
  const l0 = lot(state, lotId);
  if (l0.status !== 'draft') throw new LedgerError('bad_state', `${l0.number} is already received`);
  if (l0.hits.length === 0 && l0.bulk.length === 0) throw new LedgerError('invalid', 'Add hits or bulk counts first');
  if (l0.payout === 'credit' && !l0.customerId) throw new LedgerError('invalid', 'Store credit needs a customer on the buy');
  const unpriced = l0.hits.find((h) => h.marketCents <= 0);
  if (unpriced) throw new LedgerError('invalid', `Add a market price for ${unpriced.name}, or count it in bulk`);
  const offer = lotOffer(state.buyRates, l0);
  const paid = l0.paidCents ?? offer.totalCents;
  const method = state.buyRates.costMethod;
  const split = splitCost(state.buyRates, l0, paid, method);
  let s = state;
  const ref = `${l0.number}, ${l0.payout}`;
  const supplier = `Bought from ${l0.seller}`;
  const hits: LotHit[] = [];
  for (let i = 0; i < l0.hits.length; i++) {
    const h = l0.hits[i];
    const name = `${h.name} ${h.number} · ${h.set} (raw, ${h.condition})`;
    const sku = `${l0.number}-${String(i + 1).padStart(2, '0')}`;
    const r = addProduct(s, { sku, name, category: h.game, kind: 'raw', shelfPriceCents: h.marketCents, card: { game: h.game, set: h.set, number: h.number, name: h.name, condition: h.condition }, description: `From collection ${l0.number}.`, at });
    s = r.state;
    for (const b of exactBatches(split.hits[i], h.qty)) s = receiveBatch(s, { productId: r.productId, qty: b.qty, unitCostCents: b.unitCostCents, at, supplier, reference: ref }).state;
    s = clone(s);
    s.comps[r.productId] = { rawCents: h.marketCents, sales: [], source: h.marketSource === 'Staff' ? `Entered by staff at buy ${l0.number}` : `${h.marketSource}, read at buy ${l0.number}`, updatedAt: at };
    hits.push({ ...h, productId: r.productId, costCents: split.hits[i] });
  }
  const bulk: LotBulk[] = [];
  for (let i = 0; i < l0.bulk.length; i++) {
    const b = l0.bulk[i];
    const t = s.buyRates.tiers[b.tierId];
    let pid = findBySkuOrUpc(s, bulkSku(b.tierId))?.id;
    if (!pid) {
      const r = addProduct(s, { sku: bulkSku(b.tierId), name: `Bulk: ${t.game} ${t.label.toLowerCase()}`, category: t.game, kind: 'raw', shelfPriceCents: t.binPriceCents, description: 'Sold from the bulk bin, by the card.', at });
      s = r.state;
      pid = r.productId;
    }
    for (const x of exactBatches(split.bulk[i], b.count)) s = receiveBatch(s, { productId: pid, qty: x.qty, unitCostCents: x.unitCostCents, at, supplier, reference: ref }).state;
    bulk.push({ ...b, productId: pid, costCents: split.bulk[i] });
  }
  s = clone(s);
  const l = s.buyLots[lotId];
  Object.assign(l, { hits, bulk, paidCents: paid, status: 'received', receivedAt: at, costMethod: method });
  if (l.payout === 'credit') {
    s.customers[l.customerId!].creditCents += paid;
    (s.creditLog ??= []).push({ at, customerId: l.customerId!, cents: paid, reason: `buy ${l.number}`, kind: 'buy' });
  }
  for (const t of Object.values(s.trades))
    if (t.lotId === lotId) {
      t.status = 'bought';
      t.closedAt = at;
    }
  log(s, at, `Bought ${l.number} from ${l.seller}: ${hits.reduce((n, h) => n + h.qty, 0)} hits and ${offer.bulkCards} bulk for ${(paid / 100).toFixed(2)} ${l.payout === 'credit' ? 'in store credit' : 'cash'}`);
  return s;
}

// ---------------------------------------------------------------- scanner files

const HEADERS: Record<keyof Pick<LotHit, 'name' | 'set' | 'number' | 'condition' | 'qty' | 'marketCents'>, string[]> = {
  name: ['name', 'card name', 'product name', 'card', 'title'],
  set: ['set', 'set name', 'expansion', 'edition'],
  number: ['number', 'card number', 'collector number', 'no', '#'],
  condition: ['condition', 'cond'],
  qty: ['quantity', 'qty', 'count', 'add to quantity', 'total quantity'],
  marketCents: ['market price', 'tcg market price', 'market', 'price', 'market value', 'value', 'tcg market'],
};

/** Read a CSV line, keeping commas inside quotes. */
export function csvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

const COND: Record<string, Condition> = { nm: 'NM', 'near mint': 'NM', m: 'NM', mint: 'NM', lp: 'LP', 'lightly played': 'LP', mp: 'MP', 'moderately played': 'MP', hp: 'HP', 'heavily played': 'HP', dmg: 'DMG', damaged: 'DMG' };
const money = (t: string) => {
  const v = Number(t.replace(/[$,\s]/g, ''));
  return Number.isFinite(v) && t.trim() !== '' ? Math.round(v * 100) : NaN;
};

export interface ScanImport {
  hits: LotHit[];
  /** Cards under the hit line, counted so staff can add them to a bulk tier. */
  underLine: number;
  skipped: { row: number; reason: string }[];
  columns: Partial<Record<keyof typeof HEADERS, string>>;
}

/** Turn a scanner's CSV export into hits. Works with any file that has a name and a price column; other columns are optional. */
export function parseScannerCsv(text: string, fileName: string, r: BuyRates, game = 'Pokémon'): ScanImport {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((x) => x.trim());
  if (lines.length < 2) throw new LedgerError('invalid', 'The file has no rows');
  const head = csvRow(lines[0]).map((x) => x.toLowerCase());
  const col: Partial<Record<keyof typeof HEADERS, number>> = {};
  const columns: ScanImport['columns'] = {};
  for (const [k, names] of Object.entries(HEADERS) as [keyof typeof HEADERS, string[]][]) {
    const i = head.findIndex((h) => names.includes(h));
    if (i >= 0) {
      col[k] = i;
      columns[k] = csvRow(lines[0])[i];
    }
  }
  if (col.name == null) throw new LedgerError('invalid', 'No card name column. Expected a header like "Name" or "Product Name".');
  if (col.marketCents == null) throw new LedgerError('invalid', 'No price column. Expected a header like "Market Price" or "Price".');
  const hits: LotHit[] = [];
  const skipped: ScanImport['skipped'] = [];
  let underLine = 0;
  for (let i = 1; i < lines.length; i++) {
    const c = csvRow(lines[i]);
    const name = c[col.name] ?? '';
    const price = money(c[col.marketCents] ?? '');
    const qty = col.qty != null ? Number(c[col.qty]) || 1 : 1;
    if (!name) {
      skipped.push({ row: i + 1, reason: 'no card name' });
      continue;
    }
    if (Number.isNaN(price)) {
      skipped.push({ row: i + 1, reason: `${name}: no price` });
      continue;
    }
    if (price < r.hitLineCents) {
      underLine += qty;
      continue;
    }
    hits.push({
      name,
      game,
      set: (col.set != null && c[col.set]) || 'Unknown set',
      number: (col.number != null && c[col.number]) || '',
      condition: COND[(col.condition != null ? c[col.condition] : 'nm').toLowerCase()] ?? 'NM',
      qty: Math.max(1, Math.round(qty)),
      marketCents: price,
      marketSource: fileName || 'Scanner file',
    });
  }
  return { hits, underLine, skipped, columns };
}

// ---------------------------------------------------------------- reports

export function buyReport(s: LedgerState) {
  const done = Object.values(s.buyLots).filter((l) => l.status === 'received');
  const paid = done.reduce((n, l) => n + (l.paidCents ?? 0), 0);
  const hitMarket = done.reduce((n, l) => n + l.hits.reduce((a, h) => a + h.marketCents * h.qty, 0), 0);
  const bulkCards = done.reduce((n, l) => n + l.bulk.reduce((a, b) => a + b.count, 0), 0);
  const credit = done.filter((l) => l.payout === 'credit').reduce((n, l) => n + (l.paidCents ?? 0), 0);
  return { lots: done.length, drafts: Object.values(s.buyLots).filter((l) => l.status === 'draft').length, paidCents: paid, creditCents: credit, hitMarketCents: hitMarket, bulkCards };
}
