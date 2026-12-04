// Show Desk: a read-only look before a Whatnot show. It shows what's on the shelf and what's
// held for the show, whether preorders should wait, and market prices only where the shop has them.
// dropRadar and marketPulse are simple stand-ins with the agreed shape. Dot's modules can replace
// them later. Neither one goes online: the data is passed in.
import { batchesFor, stockOf } from './ledger';
import { shopDay } from './shopTime';
import { marketFor } from './singles';
import type { LedgerState, Show } from './types';

/** How old a reading can be before the desk calls it stale. */
export const STALE_HOURS = 48;

/** A release or restock someone heard about. Comes from outside Depot; passed in, never fetched here. */
export interface Release {
  title: string;
  /** YYYY-MM-DD. */
  date: string;
  sourceUrl?: string;
  /** When it was read. */
  fetchedAt: string;
  /** distributor: the shop's own allocation. retail_restock: a big-box store restock, not Depot stock. */
  kind: 'distributor' | 'retail_restock' | 'announcement';
  /** Depot SKU it's about, when known. */
  sku?: string;
}

export interface DropSignal {
  title: string;
  date: string;
  sourceUrl?: string;
  fetchedAt: string;
  /** Keep preorders closed for this item for now. */
  holdPreorders: boolean;
  why: string;
  productId?: string;
  /** True only for the shop's own allocation. */
  depotStock: boolean;
  stale: boolean;
}

const isStale = (fetchedAt: string, at: string) => (Date.parse(at) - Date.parse(fetchedAt)) / 3_600_000 > STALE_HOURS;

/**
 * Turn release news into one rule each: may preorders open? Only the shop's own stock can open them.
 * A retail restock somewhere else never does. Old or unmatched news keeps them closed.
 */
export function dropRadar(releases: Release[], ledger: LedgerState, at = new Date().toISOString()): DropSignal[] {
  const bySku = new Map(Object.values(ledger.products).map((p) => [p.sku, p]));
  return releases
    .map((r): DropSignal => {
      const stale = isStale(r.fetchedAt, at);
      const p = r.sku ? bySku.get(r.sku) : undefined;
      const base = { title: r.title, date: r.date, sourceUrl: r.sourceUrl, fetchedAt: r.fetchedAt, productId: p?.id, stale };
      if (r.kind === 'retail_restock') return { ...base, depotStock: false, holdPreorders: true, why: "A store restock somewhere else, not Depot stock. It can't open preorders." };
      if (stale) return { ...base, depotStock: r.kind === 'distributor', holdPreorders: true, why: `Read more than ${STALE_HOURS} hours ago. Check it again before opening preorders.` };
      if (!p) return { ...base, depotStock: false, holdPreorders: true, why: 'Not in the Depot catalog yet. Add the item before taking preorders.' };
      const received = batchesFor(ledger, p.id).reduce((n, b) => n + b.qtyReceived, 0);
      if (r.kind === 'announcement') return { ...base, depotStock: false, holdPreorders: true, why: 'Announced, but the shop has no allocation on file. Wait for the distributor.' };
      if (received === 0) return { ...base, depotStock: true, holdPreorders: true, why: 'On order from the distributor, nothing received yet. Hold preorders until the count is confirmed.' };
      return { ...base, depotStock: true, holdPreorders: false, why: `${received} received. Preorders can be counted against stock on hand.` };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface Pulse {
  productId: string;
  name: string;
  /** Only when the shop has a market price on file with a source. Never guessed. */
  marketCents?: number;
  source?: string;
  fetchedAt?: string;
  sales: number;
  stale: boolean;
}

/** Market prices from the shop's own comps. An item with none says so instead of showing a number. */
export function marketPulse(items: { productId: string }[], ledger: LedgerState, at = new Date().toISOString()): Pulse[] {
  return items.map(({ productId }) => {
    const p = ledger.products[productId];
    const c = ledger.comps[productId];
    const m = marketFor(ledger, productId);
    if (!c || m === undefined || !c.source) return { productId, name: p?.name ?? '', sales: 0, stale: false };
    return { productId, name: p.name, marketCents: m, source: c.source, fetchedAt: c.updatedAt, sales: c.sales.length, stale: isStale(c.updatedAt, at) };
  });
}

export interface DeskRow {
  productId: string;
  name: string;
  price: number;
  /** Still on the shelf and the website. */
  available: number;
  /** Set aside for this show. */
  heldHere: number;
  /** Set aside for other shows or waiting on a payment. */
  heldElsewhere: number;
  pulse: Pulse;
  signal?: DropSignal;
  notes: string[];
}

export interface Desk {
  show: Show;
  rows: DeskRow[];
  signals: DropSignal[];
  /** Upcoming releases the desk has nothing on. */
  empty: boolean;
  staleSignals: number;
  heldUnits: number;
}

/** Everything the desk shows for one planned show. Reads only. */
export function showDesk(s: LedgerState, showId: string, releases: Release[], at = new Date().toISOString()): Desk {
  const show = s.shows[showId];
  if (!show) throw new Error('No such show');
  const signals = dropRadar(releases, s, at);
  const ids = Object.keys(show.reservations);
  const pulses = new Map(marketPulse(ids.map((productId) => ({ productId })), s, at).map((p) => [p.productId, p]));
  const rows: DeskRow[] = ids.map((pid) => {
    const p = s.products[pid];
    const st = stockOf(s, pid);
    let here = 0;
    for (const b of batchesFor(s, pid)) here += s.stock[b.id].reserved[showId] ?? 0;
    const signal = signals.find((x) => x.productId === pid && x.depotStock);
    const notes: string[] = [];
    if (here === 0) notes.push('Nothing left held for this show. It sold or went back on the shelf.');
    if (st.available === 0 && here > 0) notes.push('Shows sold out on the website while it is held.');
    if (p.releaseDate && p.releaseDate > shopDay(at)) notes.push(`Street date ${p.releaseDate}. Don't open it on stream before then.`);
    return {
      productId: pid,
      name: p.name,
      price: p.shelfPriceCents,
      available: st.available,
      heldHere: here,
      heldElsewhere: st.reserved - here + st.held,
      pulse: pulses.get(pid)!,
      signal,
      notes,
    };
  });
  return {
    show,
    rows: rows.sort((a, b) => b.heldHere - a.heldHere || a.name.localeCompare(b.name)),
    signals,
    empty: signals.length === 0,
    staleSignals: signals.filter((x) => x.stale).length,
    heldUnits: rows.reduce((n, r) => n + r.heldHere, 0),
  };
}
