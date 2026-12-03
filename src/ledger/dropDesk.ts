// Drop Desk: restock reports from collectors, staff drop notes, and Depot's own incoming stock.
// Nothing here reads another store's inventory. Reports are what collectors say they saw, marked
// unverified, and anyone can flag a bad one. Incoming stock is Depot's own orders from its distributor.
import { batchesFor, fmt, log, nextId, receiveBatch, stockOf } from './ledger';
import { shopDay } from './shopTime';
import { dropRadar, type Release } from './showDesk';
import { LedgerError, type DropNote, type IncomingShipment, type LedgerState, type Product, type ReportKind, type RestockReport, type ShelfCount, type StoreSpot } from './types';

const clone = <T>(v: T): T => structuredClone(v);
const HOUR = 3_600_000;

/** Reports older than this drop off the map. */
export const REPORT_MAX_HOURS = 24;

export type AgeBucket = 'hour' | 'six' | 'older';
export const AGE_LABEL: Record<AgeBucket, string> = { hour: 'Last hour', six: 'Last 6 hours', older: 'Older' };
export const SHELF_LABEL: Record<ShelfCount, string> = { under10: 'Under 10 on the shelf', '10plus': '10 or more on the shelf' };
export const KIND_LABEL: Record<ReportKind, string> = { restock: 'On the shelf', truck: 'Delivery truck', shelf_stocked: 'Being stocked' };

export function ageBucket(reportAt: string, at: string): AgeBucket {
  const h = (Date.parse(at) - Date.parse(reportAt)) / HOUR;
  return h <= 1 ? 'hour' : h <= 6 ? 'six' : 'older';
}

export function ageText(reportAt: string, at: string): string {
  const min = Math.max(0, Math.round((Date.parse(at) - Date.parse(reportAt)) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return `${h} hr${h === 1 ? '' : 's'} ago`;
}

/** Straight-line miles between two spots on the drawn map. */
export function milesBetween(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10;
}

function store(s: LedgerState, id: string): StoreSpot {
  const st = s.drops.stores[id];
  if (!st) throw new LedgerError('not_found', 'That store is not on the map');
  return st;
}

function report(s: LedgerState, id: string): RestockReport {
  const r = s.drops.reports[id];
  if (!r) throw new LedgerError('not_found', 'That report is gone');
  return r;
}

const handleOf = (h: string) => h.trim().replace(/^@/, '').toLowerCase();

// ---------------------------------------------------------------- reports

export interface ReportInput {
  storeId: string;
  product: string;
  productId?: string;
  shelf?: ShelfCount;
  kind: ReportKind;
  by: string;
  at: string;
}

export function addReport(state: LedgerState, input: ReportInput): { state: LedgerState; reportId: string } {
  const by = handleOf(input.by);
  if (!by) throw new LedgerError('invalid', 'Add your name or handle so others can see who reported it');
  if (!input.product.trim()) throw new LedgerError('invalid', 'Say what product you saw');
  const s = clone(state);
  const st = store(s, input.storeId);
  if (st.depot) throw new LedgerError('invalid', "Card Depot 412's own stock comes from its inventory, not from reports");
  if (input.kind === 'restock' && !input.shelf) throw new LedgerError('invalid', 'Pick how many were on the shelf');
  if (input.productId && !s.products[input.productId]) throw new LedgerError('not_found', 'That item is not in the catalog');
  const id = nextId(s, 'rpt');
  s.drops.reports[id] = {
    id,
    at: input.at,
    storeId: st.id,
    product: input.product.trim(),
    productId: input.productId ?? matchProduct(s, input.product)?.id,
    shelf: input.shelf,
    kind: input.kind,
    by,
    confirms: [],
    flags: [],
  };
  return { state: s, reportId: id };
}

/** Someone else saw it too. The reporter can't confirm their own report. */
export function confirmReport(state: LedgerState, id: string, who: string): LedgerState {
  const h = handleOf(who);
  if (!h) throw new LedgerError('invalid', 'Add your name or handle');
  const s = clone(state);
  const r = report(s, id);
  if (r.by === h) throw new LedgerError('invalid', "You can't confirm your own report");
  if (!r.confirms.includes(h)) r.confirms.push(h);
  r.flags = r.flags.filter((f) => f !== h);
  return s;
}

/** Mark a report as wrong. Once enough people flag it, it leaves the map until staff restore it. */
export function flagReport(state: LedgerState, id: string, who: string): LedgerState {
  const h = handleOf(who);
  if (!h) throw new LedgerError('invalid', 'Add your name or handle');
  const s = clone(state);
  const r = report(s, id);
  if (r.by === h) throw new LedgerError('invalid', "You can't flag your own report. Ask staff to remove it.");
  if (!r.flags.includes(h)) r.flags.push(h);
  r.confirms = r.confirms.filter((c) => c !== h);
  if (!r.hidden && r.flags.length >= s.drops.flagLimit) r.hidden = 'flags';
  return s;
}

/** Staff hide or restore a report. Restoring clears its flags. */
export function moderateReport(state: LedgerState, id: string, hide: boolean, at: string, staffName: string): LedgerState {
  const s = clone(state);
  const r = report(s, id);
  if (hide) r.hidden = 'staff';
  else {
    r.hidden = undefined;
    r.flags = [];
  }
  log(s, at, `${staffName} ${hide ? 'removed' : 'restored'} a restock report for ${r.product}`);
  return s;
}

export interface MapPin {
  report: RestockReport;
  store: StoreSpot;
  bucket: AgeBucket;
  miles: number;
  depot?: DepotLine;
}

const depotSpot = (s: LedgerState) => Object.values(s.drops.stores).find((x) => x.depot) ?? { x: 0, y: 0 };

/** Reports on the map: the last day only, hidden ones left out, newest first. */
export function mapPins(s: LedgerState, at: string, opts: { query?: string; radiusMi?: number } = {}): MapPin[] {
  const home = depotSpot(s);
  const q = opts.query?.trim().toLowerCase();
  return Object.values(s.drops.reports)
    .filter((r) => !r.hidden && Date.parse(at) - Date.parse(r.at) <= REPORT_MAX_HOURS * HOUR && Date.parse(r.at) <= Date.parse(at))
    .map((r) => {
      const st = s.drops.stores[r.storeId];
      return { report: r, store: st, bucket: ageBucket(r.at, at), miles: milesBetween(st, home), depot: depotLine(s, r.productId) };
    })
    .filter((p) => (opts.radiusMi === undefined ? true : p.miles <= opts.radiusMi))
    .filter((p) => !q || p.report.product.toLowerCase().includes(q) || (p.report.productId && s.products[p.report.productId]?.name.toLowerCase().includes(q)))
    .sort((a, b) => b.report.at.localeCompare(a.report.at));
}

/** Reports staff should look at: flagged or hidden, newest first. */
export function reviewQueue(s: LedgerState): RestockReport[] {
  return Object.values(s.drops.reports)
    .filter((r) => r.hidden || r.flags.length > 0)
    .sort((a, b) => b.at.localeCompare(a.at));
}

// ---------------------------------------------------------------- watches and alerts

export function addWatch(state: LedgerState, input: { handle: string; query: string; radiusMi: number }): { state: LedgerState; watchId: string } {
  const handle = handleOf(input.handle);
  if (!handle) throw new LedgerError('invalid', 'Add a name or handle for the alert');
  if (!input.query.trim()) throw new LedgerError('invalid', 'Say what to watch for');
  if (!Number.isFinite(input.radiusMi) || input.radiusMi <= 0 || input.radiusMi > 50) throw new LedgerError('invalid', 'Pick a radius between 1 and 50 miles');
  const s = clone(state);
  const id = nextId(s, 'wch');
  s.drops.watches[id] = { id, handle, query: input.query.trim(), radiusMi: input.radiusMi };
  return { state: s, watchId: id };
}

export function removeWatch(state: LedgerState, id: string): LedgerState {
  const s = clone(state);
  delete s.drops.watches[id];
  return s;
}

export interface DropAlert {
  watchId: string;
  handle: string;
  pin: MapPin;
  /** The alert text, plain. */
  text: string;
}

/**
 * What each watcher would be sent: reports in their radius from the last 6 hours that match what they watch.
 * Nothing is sent from the demo; this is the list a text or push would go out from.
 */
export function alertsFor(s: LedgerState, at: string): DropAlert[] {
  const out: DropAlert[] = [];
  for (const w of Object.values(s.drops.watches)) {
    for (const pin of mapPins(s, at, { query: w.query, radiusMi: w.radiusMi })) {
      if (pin.bucket === 'older') continue;
      const shelf = pin.report.shelf ? `, ${SHELF_LABEL[pin.report.shelf].toLowerCase()}` : '';
      out.push({
        watchId: w.id,
        handle: w.handle,
        pin,
        text: `${pin.report.product}: ${KIND_LABEL[pin.report.kind].toLowerCase()} at ${pin.store.name}${shelf}. Reported ${ageText(pin.report.at, at)}, ${pin.miles} mi away. Unverified.`,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- Depot's own stock

export interface DepotLine {
  productId: string;
  name: string;
  priceCents: number;
  available: number;
}

const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
const ALIASES: Record<string, string> = { etb: 'elite trainer box', bb: 'booster box' };

/** The catalog item a collector's words most likely mean. Needs at least two matching words. */
export function matchProduct(s: LedgerState, text: string): Product | undefined {
  const want = words(text.toLowerCase().replace(/\b(etb|bb)\b/g, (m) => ALIASES[m]));
  let best: Product | undefined;
  let score = 1;
  for (const p of Object.values(s.products)) {
    if (!p.active || p.kind !== 'sealed') continue;
    const have = new Set(words(p.name));
    const n = want.filter((w) => have.has(w)).length;
    if (n > score) {
      best = p;
      score = n;
    }
  }
  return best;
}

/** Only when Card Depot 412 has it for sale right now. No line means no stock, so nothing is shown. */
export function depotLine(s: LedgerState, productId: string | undefined): DepotLine | undefined {
  if (!productId) return undefined;
  const p = s.products[productId];
  if (!p || !p.active) return undefined;
  const available = stockOf(s, productId).available;
  if (available <= 0) return undefined;
  return { productId, name: p.name, priceCents: p.shelfPriceCents, available };
}

/** The plain line shown under an alert when the shop stocks the item. */
export const depotLineText = (d: DepotLine) => `In stock at Card Depot 412 · ${fmt(d.priceCents)} · Reserve for pickup`;

// ---------------------------------------------------------------- incoming stock

export function addIncoming(
  state: LedgerState,
  input: { productId: string; qty: number; unitCostCents: number; eta: string; supplier: string; at: string },
): { state: LedgerState; incomingId: string } {
  if (!Number.isInteger(input.qty) || input.qty < 1) throw new LedgerError('invalid', 'Quantity must be a whole number of at least 1');
  if (!Number.isInteger(input.unitCostCents) || input.unitCostCents < 0) throw new LedgerError('invalid', 'Unit cost must be whole cents');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eta)) throw new LedgerError('invalid', 'Give the arrival date as a day');
  if (!input.supplier.trim()) throw new LedgerError('invalid', 'Name the supplier');
  const s = clone(state);
  const p = s.products[input.productId];
  if (!p) throw new LedgerError('not_found', 'That item is not in the catalog');
  const id = nextId(s, 'inc');
  s.drops.incoming[id] = { id, productId: p.id, qty: input.qty, unitCostCents: input.unitCostCents, eta: input.eta, supplier: input.supplier.trim(), status: 'ordered' };
  log(s, input.at, `${input.qty} × ${p.name} on order from ${input.supplier.trim()}, due ${input.eta}`);
  return { state: s, incomingId: id };
}

export function markIncomingShipped(state: LedgerState, id: string, at: string): LedgerState {
  const s = clone(state);
  const inc = s.drops.incoming[id];
  if (!inc) throw new LedgerError('not_found', 'That shipment is gone');
  if (inc.status !== 'ordered') throw new LedgerError('bad_state', 'Only an ordered shipment can be marked shipped');
  inc.status = 'shipped';
  log(s, at, `Shipment of ${s.products[inc.productId]?.name} marked shipped`);
  return s;
}

/** Count the box in. Stock goes on the shelf at the cost on the order, through the ledger. */
export function receiveIncoming(state: LedgerState, id: string, at: string, qtyReceived?: number): LedgerState {
  const inc = state.drops.incoming[id];
  if (!inc) throw new LedgerError('not_found', 'That shipment is gone');
  if (inc.status === 'received') throw new LedgerError('bad_state', 'Already received');
  const qty = qtyReceived ?? inc.qty;
  const r = receiveBatch(state, { productId: inc.productId, qty, unitCostCents: inc.unitCostCents, at, supplier: inc.supplier, reference: inc.id });
  const s = r.state;
  s.drops.incoming[id] = { ...s.drops.incoming[id], status: 'received', batchId: r.batchId, qty };
  return s;
}

export interface IncomingRow {
  shipment: IncomingShipment;
  product: Product;
  /** Collectors who asked to hear when it's in. */
  waiting: number;
  late: boolean;
}

/** Depot's open orders, soonest first. */
export function incomingBoard(s: LedgerState, at: string): IncomingRow[] {
  const today = shopDay(at);
  return Object.values(s.drops.incoming)
    .filter((i) => i.status !== 'received')
    .map((i) => ({
      shipment: i,
      product: s.products[i.productId],
      waiting: s.wants.filter((w) => w.productId === i.productId && !w.notifiedAt).length,
      late: i.eta < today,
    }))
    .filter((r) => r.product)
    .sort((a, b) => a.shipment.eta.localeCompare(b.shipment.eta));
}

/** Collector reports of deliveries and staff stocking shelves elsewhere, from the last day. Unverified. */
export function truckReports(s: LedgerState, at: string): MapPin[] {
  return mapPins(s, at).filter((p) => p.report.kind !== 'restock');
}

// ---------------------------------------------------------------- drop feed and calendar

export function addNote(state: LedgerState, input: { by: string; text: string; productId?: string; at: string }): { state: LedgerState; noteId: string } {
  if (!input.by.trim()) throw new LedgerError('invalid', 'Who is posting this?');
  const text = input.text.trim();
  if (!text) throw new LedgerError('invalid', 'Write the note first');
  if (text.length > 280) throw new LedgerError('invalid', 'Keep a drop note under 280 characters');
  const s = clone(state);
  if (input.productId && !s.products[input.productId]) throw new LedgerError('not_found', 'That item is not in the catalog');
  const id = nextId(s, 'nte');
  s.drops.notes[id] = { id, at: input.at, by: input.by.trim(), text, productId: input.productId };
  log(s, input.at, `${input.by.trim()} posted a drop note`);
  return { state: s, noteId: id };
}

export function removeNote(state: LedgerState, id: string): LedgerState {
  const s = clone(state);
  delete s.drops.notes[id];
  return s;
}

export function dropFeed(s: LedgerState): DropNote[] {
  return Object.values(s.drops.notes).sort((a, b) => b.at.localeCompare(a.at));
}

export interface CalendarEntry {
  date: string;
  title: string;
  kind: 'release' | 'incoming' | 'announcement' | 'restock_elsewhere';
  /** One plain line on what it means for the shop. */
  detail: string;
  productId?: string;
  depot?: DepotLine;
  stale?: boolean;
}

/**
 * Release dates and Depot's own arrivals on one list, soonest first, from today on.
 * Releases come from the passed-in news (the drop radar), catalog release dates and Depot's open orders.
 */
export function dropCalendar(s: LedgerState, releases: Release[], at: string): CalendarEntry[] {
  const today = shopDay(at);
  const out: CalendarEntry[] = [];
  const seen = new Set<string>();
  for (const i of incomingBoard(s, at)) {
    out.push({ date: i.shipment.eta, title: i.product.name, kind: 'incoming', productId: i.product.id, detail: `${i.shipment.qty} arriving at Card Depot 412${i.late ? ' (late)' : ''}`, depot: depotLine(s, i.product.id) });
    seen.add(`${i.product.id}|${i.shipment.eta}`);
  }
  for (const p of Object.values(s.products)) {
    if (!p.releaseDate || p.releaseDate < today || !p.active) continue;
    if (seen.has(`${p.id}|${p.releaseDate}`)) continue;
    const received = batchesFor(s, p.id).length > 0;
    out.push({ date: p.releaseDate, title: p.name, kind: 'release', productId: p.id, detail: received ? 'Release day' : 'Release day. Not in stock yet; the want list hears first.' });
    seen.add(`${p.id}|${p.releaseDate}`);
  }
  for (const sig of dropRadar(releases, s, at)) {
    if (sig.date < today) continue;
    if (sig.productId && seen.has(`${sig.productId}|${sig.date}`)) continue;
    const kind: CalendarEntry['kind'] = sig.depotStock ? 'release' : sig.why.startsWith('A store restock') ? 'restock_elsewhere' : 'announcement';
    out.push({ date: sig.date, title: sig.title.replace(/\s*\(sample\)$/, ''), kind, productId: sig.productId, detail: sig.why, depot: depotLine(s, sig.productId), stale: sig.stale });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** Counts for the back office tile. */
export function dropSummary(s: LedgerState, at: string) {
  return {
    reports: mapPins(s, at).length,
    review: reviewQueue(s).filter((r) => !r.hidden || r.hidden === 'flags').length,
    incoming: incomingBoard(s, at).length,
    notes: Object.keys(s.drops.notes).length,
  };
}
