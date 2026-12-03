// Sealed sports deal finder: hobby boxes and cases other people are selling, held up against the
// shop's own shelf price, recent sold prices and what its distributor charged.
// It reads only. Listings and sold prices are passed in (sample ones for now); nothing is fetched,
// bid on or bought here. Costs come only from batches the shop received or orders it placed.
import { dropCalendar } from './dropDesk';
import { shopDay } from './shopTime';
import { batchesFor, fmt, stockOf } from './ledger';
import type { Release } from './showDesk';
import type { LedgerState, Product } from './types';

export const SEALED_STALE_HOURS = 24;
export const SPORTS = ['Football', 'Baseball', 'Basketball', 'Hockey', 'Soccer'];
/** Days of stock past which a box counts as overstocked. */
export const OVERSTOCK_DAYS = 60;
/** Days of stock under which a selling box counts as running low. */
export const LOW_DAYS = 21;

const DAY = 86_400_000;
const SPORT_WORDS = /\b(topps|panini|bowman|upper deck|leaf|donruss|prizm|football|baseball|basketball|hockey|soccer|nfl|mlb|nba|nhl)\b/i;
const NOT_SPORTS = /\b(marvel|pok[eé]mon|lorcana|star wars|dragon ball|magic|yu-?gi-?oh|one piece)\b/i;

/** A sealed sports box or case the shop carries. */
export function isSportsSealed(p: Product): boolean {
  return p.kind === 'sealed' && SPORTS.includes(p.category ?? '');
}

/** A title (from a listing or release news) that reads like sports wax. */
export function isSportsTitle(t: string): boolean {
  return SPORT_WORDS.test(t) && !NOT_SPORTS.test(t);
}

/** The single box a product is counted in: a case becomes its box and how many boxes it holds. */
export function boxOf(s: LedgerState, p: Product): { box: Product; perUnit: number } {
  const inner = p.contains ? s.products[p.contains.productId] : undefined;
  return inner ? { box: inner, perUnit: p.contains!.qty } : { box: p, perUnit: 1 };
}

/** Case products that hold this box, with how many boxes each holds. */
function casesOf(s: LedgerState, boxId: string): { p: Product; qty: number }[] {
  return Object.values(s.products)
    .filter((p) => p.contains?.productId === boxId)
    .map((p) => ({ p, qty: p.contains!.qty }));
}

// ---------------------------------------------------------------- cost on record

export interface CostOnRecord {
  /** Per box. */
  cents: number;
  /** invoice: a received batch with an invoice number. received: a received batch with no invoice number. on_order: an open distributor order. */
  from: 'invoice' | 'received' | 'on_order';
  at: string;
  detail: string;
}

const day10 = (iso: string) => shopDay(iso);

/**
 * What the shop last paid its distributor for one box, from its own records only:
 * the newest received batch (box or case), then an open order. No record means no number.
 */
export function boxCost(s: LedgerState, boxId: string): CostOnRecord | undefined {
  const got: CostOnRecord[] = [];
  for (const b of batchesFor(s, boxId)) {
    if (b.sourceBatchId) continue; // split from a case: the case batch carries the real invoice
    got.push({ cents: b.unitCostCents, from: b.reference ? 'invoice' : 'received', at: b.receivedAt, detail: `Received ${day10(b.receivedAt)}${b.supplier ? ` from ${b.supplier}` : ''}${b.reference ? `, invoice ${b.reference}` : ''}` });
  }
  for (const c of casesOf(s, boxId)) {
    for (const b of batchesFor(s, c.p.id)) {
      got.push({ cents: Math.round(b.unitCostCents / c.qty), from: b.reference ? 'invoice' : 'received', at: b.receivedAt, detail: `Case of ${c.qty} received ${day10(b.receivedAt)}${b.supplier ? ` from ${b.supplier}` : ''}${b.reference ? `, invoice ${b.reference}` : ''}` });
    }
  }
  if (got.length) return got.sort((a, b) => b.at.localeCompare(a.at))[0];
  const open = Object.values(s.drops?.incoming ?? {}).filter((i) => i.status !== 'received');
  const orders: CostOnRecord[] = [];
  for (const i of open) {
    if (i.productId === boxId) orders.push({ cents: i.unitCostCents, from: 'on_order', at: i.eta, detail: `On order from ${i.supplier}, due ${i.eta}` });
    const c = casesOf(s, boxId).find((x) => x.p.id === i.productId);
    if (c) orders.push({ cents: Math.round(i.unitCostCents / c.qty), from: 'on_order', at: i.eta, detail: `Case on order from ${i.supplier}, due ${i.eta}` });
  }
  return orders.sort((a, b) => b.at.localeCompare(a.at))[0];
}

export const COST_LABEL: Record<CostOnRecord['from'], string> = {
  invoice: 'distributor invoice',
  received: 'received stock, no invoice number on file',
  on_order: 'open distributor order',
};

// ---------------------------------------------------------------- sell speed

export interface Speed {
  /** Boxes sold in the last 30 days (cases count as their boxes). */
  sold30: number;
  /** Boxes sold in the window used for the rate. */
  sold: number;
  /** Days the rate is taken over: 90, or since the first box came in if that's sooner. */
  days: number;
  perWeek: number;
  onHand: number;
  incoming: number;
  /** Days on hand plus incoming would last at this rate. Missing when nothing sold. */
  daysOfStock?: number;
  status: 'low' | 'healthy' | 'over' | 'no_sales' | 'none';
  note: string;
}

/** How fast a box sells for this shop, from its own paid orders. */
export function boxSpeed(s: LedgerState, boxId: string, at: string): Speed {
  const t = Date.parse(at);
  const cases = casesOf(s, boxId);
  const per = new Map<string, number>([[boxId, 1], ...cases.map((c) => [c.p.id, c.qty] as [string, number])]);
  const firsts = [...per.keys()].flatMap((id) => batchesFor(s, id).map((b) => Date.parse(b.receivedAt)));
  const first = firsts.length ? Math.min(...firsts) : t;
  const days = Math.max(1, Math.min(90, Math.round((t - first) / DAY)));
  let sold = 0;
  let sold30 = 0;
  for (const o of Object.values(s.orders)) {
    if (o.status !== 'paid') continue;
    const when = Date.parse(o.paidAt ?? o.createdAt);
    if (when > t) continue;
    for (const l of o.lines) {
      const k = per.get(l.productId);
      if (!k) continue;
      if (t - when <= days * DAY) sold += l.qty * k;
      if (t - when <= 30 * DAY) sold30 += l.qty * k;
    }
  }
  for (const r of Object.values(s.returns)) {
    const when = Date.parse(r.at);
    for (const l of r.lines) {
      const k = per.get(l.productId);
      if (!k || when > t) continue;
      if (t - when <= days * DAY) sold -= l.qty * k;
      if (t - when <= 30 * DAY) sold30 -= l.qty * k;
    }
  }
  sold = Math.max(0, sold);
  sold30 = Math.max(0, sold30);
  const onHand = [...per].reduce((n, [id, k]) => n + stockOf(s, id).available * k, 0);
  const incoming = Object.values(s.drops?.incoming ?? {})
    .filter((i) => i.status !== 'received' && per.has(i.productId))
    .reduce((n, i) => n + i.qty * per.get(i.productId)!, 0);
  const perDay = sold / days;
  const perWeek = Math.round(perDay * 7 * 10) / 10;
  const daysOfStock = perDay > 0 ? Math.round((onHand + incoming) / perDay) : undefined;
  const have = onHand + incoming;
  let status: Speed['status'];
  let note: string;
  if (!firsts.length && !incoming) {
    status = 'none';
    note = 'Never stocked.';
  } else if (perDay === 0) {
    status = have > 0 && days >= 14 ? 'no_sales' : 'healthy';
    note = have > 0 ? `None sold in ${days} days with ${have} on hand${incoming ? ' or coming' : ''}.` : 'None sold and none on hand.';
  } else if (daysOfStock! > OVERSTOCK_DAYS) {
    status = 'over';
    note = `About ${daysOfStock} days of stock at ${sold} sold in ${days} days.`;
  } else if (daysOfStock! < LOW_DAYS) {
    status = 'low';
    note = `About ${daysOfStock} days left at ${sold} sold in ${days} days.`;
  } else {
    status = 'healthy';
    note = `About ${daysOfStock} days of stock at ${sold} sold in ${days} days.`;
  }
  return { sold30, sold, days, perWeek, onHand, incoming, daysOfStock, status, note };
}

export const SPEED_LABEL: Record<Speed['status'], string> = { low: 'Running low', healthy: 'Healthy', over: 'Overstocked', no_sales: 'Not selling', none: 'Not stocked' };

// ---------------------------------------------------------------- sold prices

/** One recent sale of a sealed box or case somewhere else. Passed in; never fetched here. */
export interface SealedSold {
  /** Depot SKU of the box or case that sold. */
  sku: string;
  at: string;
  priceCents: number;
  venue: string;
  source: 'sample' | 'ebay' | 'staff';
}

export interface SoldRef {
  /** Middle sale price per box over the last 30 days. */
  medianCents: number;
  count: number;
  lastAt: string;
  sample: boolean;
}

/** Recent sold prices for a box, per box (case sales are split into their boxes). */
export function soldRef(s: LedgerState, boxId: string, sold: SealedSold[], at: string): SoldRef | undefined {
  const t = Date.parse(at);
  const bySku = new Map(Object.values(s.products).map((p) => [p.sku, p]));
  const prices: number[] = [];
  let last = '';
  let sample = false;
  for (const x of sold) {
    const p = bySku.get(x.sku);
    if (!p) continue;
    const { box, perUnit } = boxOf(s, p);
    if (box.id !== boxId) continue;
    const when = Date.parse(x.at);
    if (when > t || t - when > 30 * DAY) continue;
    prices.push(Math.round(x.priceCents / perUnit));
    if (x.at > last) last = x.at;
    if (x.source === 'sample') sample = true;
  }
  if (!prices.length) return undefined;
  prices.sort((a, b) => a - b);
  const mid = prices.length >> 1;
  const medianCents = prices.length % 2 ? prices[mid] : Math.round((prices[mid - 1] + prices[mid]) / 2);
  return { medianCents, count: prices.length, lastAt: last, sample };
}

// ---------------------------------------------------------------- listings

export interface SealedListing {
  id: string;
  title: string;
  /** Where it was read. 'sample' listings are made up for the demo. */
  source: 'sample' | 'ebay';
  kind: 'buy_now' | 'auction';
  priceCents: number;
  shippingCents: number;
  fetchedAt: string;
  endsAt?: string;
  url?: string;
  /** Depot SKU or UPC it matches, when known. A case SKU counts as its boxes. */
  sku?: string;
  upc?: string;
  /** Total boxes in the listing: 1 for a box, 12 for a case of 12. */
  boxes: number;
  seller?: { feedback?: number; pct?: number };
  /** The photos show the factory wrap or the case tape. */
  wrapPhotos?: boolean;
}

export type SealedVerdict = 'deal' | 'fair' | 'over' | 'unknown';
export type Risk = 'low' | 'medium' | 'high';

export interface SealedDealRow {
  listing: SealedListing;
  /** The box the listing is counted in, when it matches the catalog. */
  box?: Product;
  landedCents: number;
  perBoxCents: number;
  shelfCents?: number;
  sold?: SoldRef;
  /** What one box should sell for: the lower of the shelf price and recent sales. */
  sellCents?: number;
  sellFrom?: 'shelf' | 'sold';
  /** True when the sell price is a guess from sold prices because the shop doesn't carry it. */
  estimated: boolean;
  profitPerBoxCents?: number;
  totalProfitCents?: number;
  /** Profit as a share of the sell price. */
  marginPct?: number;
  /** Highest landed price per box that still makes the target margin. */
  maxPerBoxCents?: number;
  cost?: CostOnRecord;
  /** Recorded cost minus this listing's price per box. Positive: the listing is cheaper than the distributor. */
  vsCostCents?: number;
  verdict: SealedVerdict;
  why: string;
  risk: Risk;
  riskWhy: string[];
  speed?: Speed;
  /** Set when buying more would pile onto slow stock. */
  overstock?: string;
  stale: boolean;
  flags: string[];
}

const RESEAL_WORDS = /\b(resealed?|re-?wrapped|no shrink|no wrap|unsealed|opened|loose packs?|repack(ed)?|searched)\b/i;

function riskFor(l: SealedListing, perBox: number, sold?: SoldRef): { risk: Risk; why: string[] } {
  const high: string[] = [];
  const med: string[] = [];
  const word = l.title.match(RESEAL_WORDS)?.[0];
  if (word) high.push(`The listing says "${word.toLowerCase()}".`);
  if (sold) {
    const under = (sold.medianCents - perBox) / sold.medianCents;
    if (under > 0.35) high.push(`${Math.round(under * 100)}% under recent sales. A price this low is the most common sign of a resealed or swapped box.`);
    else if (under > 0.25) med.push(`${Math.round(under * 100)}% under recent sales. Check the wrap closely.`);
  }
  if (l.seller?.feedback !== undefined && l.seller.feedback < 50) med.push(`New seller: ${l.seller.feedback} sales.`);
  if (l.seller?.pct !== undefined && l.seller.pct < 98) med.push(`Seller feedback ${l.seller.pct}%.`);
  if (l.wrapPhotos === false) med.push('No photo of the factory wrap or case tape.');
  const risk: Risk = high.length || med.length >= 2 ? 'high' : med.length ? 'medium' : 'low';
  return { risk, why: [...high, ...med] };
}

function matchListing(s: LedgerState, l: SealedListing): Product | undefined {
  const all = Object.values(s.products);
  return (l.sku ? all.find((p) => p.sku === l.sku) : undefined) ?? (l.upc ? all.find((p) => p.upc === l.upc) : undefined);
}

/** Score each listing. dealPct is the profit margin that counts as a deal (0.15 = 15%). */
export function findSealedDeals(s: LedgerState, listings: SealedListing[], sold: SealedSold[], at = new Date().toISOString(), dealPct = 0.15): SealedDealRow[] {
  return listings
    .map((l): SealedDealRow => {
      const boxes = Math.max(1, Math.round(l.boxes));
      const landed = l.priceCents + l.shippingCents;
      const perBox = Math.round(landed / boxes);
      const stale = (Date.parse(at) - Date.parse(l.fetchedAt)) / 3_600_000 > SEALED_STALE_HOURS;
      const ended = !!l.endsAt && l.endsAt <= at;
      const flags: string[] = [];
      if (l.source === 'sample') flags.push('Sample listing');
      if (l.kind === 'auction') flags.push('Auction: the price can still go up');
      if (stale) flags.push(`Read more than ${SEALED_STALE_HOURS} hours ago`);
      if (ended) flags.push('Listing has ended');
      const p = matchListing(s, l);
      const box = p ? boxOf(s, p).box : undefined;
      const sref = box ? soldRef(s, box.id, sold, at) : undefined;
      const { risk, why: riskWhy } = riskFor(l, perBox, sref);
      const base = { listing: l, box, landedCents: landed, perBoxCents: perBox, sold: sref, risk, riskWhy, stale, flags, estimated: false };
      if (!box) return { ...base, verdict: 'unknown', why: 'Not in the Depot catalog, so there is no shelf price or sold price to compare. Add the item first.' };
      if (sref && sref.count < 3) flags.push(`Only ${sref.count} recent sale${sref.count === 1 ? '' : 's'} on file`);
      const carried = box.active && box.shelfPriceCents > 0;
      const shelf = carried ? box.shelfPriceCents : undefined;
      const speed = boxSpeed(s, box.id, at);
      const cost = boxCost(s, box.id);
      let sellCents: number | undefined;
      let sellFrom: 'shelf' | 'sold' | undefined;
      if (shelf !== undefined && sref) [sellCents, sellFrom] = sref.medianCents < shelf ? [sref.medianCents, 'sold'] : [shelf, 'shelf'];
      else if (shelf !== undefined) [sellCents, sellFrom] = [shelf, 'shelf'];
      else if (sref) [sellCents, sellFrom] = [sref.medianCents, 'sold'];
      const estimated = shelf === undefined && sellCents !== undefined;
      if (estimated) flags.push('Not on your shelf: profit uses recent sold prices');
      const overstock = speed.status === 'over' || speed.status === 'no_sales' ? `You already have ${speed.onHand}${speed.incoming ? ` and ${speed.incoming} coming` : ''}. ${speed.note}` : undefined;
      const vsCostCents = cost ? cost.cents - perBox : undefined;
      if (sellCents === undefined) return { ...base, shelfCents: shelf, speed, cost, vsCostCents, overstock, verdict: 'unknown', why: 'No shelf price and no recent sales on file for this box. Look up sold prices first.' };
      const profit = sellCents - perBox;
      const margin = profit / sellCents;
      const maxPerBoxCents = Math.floor(sellCents * (1 - dealPct));
      const verdict: SealedVerdict = ended ? 'unknown' : margin >= dealPct ? 'deal' : margin >= 0 ? 'fair' : 'over';
      const at$ = sellFrom === 'sold' ? `recent sales of ${fmt(sellCents)}` : `your ${fmt(sellCents)} shelf price`;
      const why =
        verdict === 'over'
          ? `${fmt(-profit)} a box over ${at$}, shipping included.`
          : verdict === 'unknown'
            ? 'Listing has ended.'
            : `${fmt(profit)} profit a box at ${at$}, shipping included.`;
      return {
        ...base,
        shelfCents: shelf,
        sellCents,
        sellFrom,
        estimated,
        profitPerBoxCents: profit,
        totalProfitCents: profit * boxes,
        marginPct: margin,
        maxPerBoxCents,
        cost,
        vsCostCents,
        verdict,
        why,
        speed,
        overstock,
      };
    })
    .sort((a, b) => sealedRank(a) - sealedRank(b) || (b.marginPct ?? -9) - (a.marginPct ?? -9));
}

const sealedRank = (r: SealedDealRow) =>
  (r.verdict === 'deal' ? 0 : r.verdict === 'fair' ? 1 : r.verdict === 'unknown' ? 2 : 3) + (r.risk === 'high' ? 1.5 : r.risk === 'medium' ? 0.3 : 0) + (r.overstock ? 0.6 : 0) + (r.stale ? 0.8 : 0);

export function sealedDealSummary(rows: SealedDealRow[]) {
  return {
    deals: rows.filter((r) => r.verdict === 'deal' && r.risk !== 'high').length,
    risky: rows.filter((r) => r.risk === 'high').length,
    overstock: rows.filter((r) => r.overstock && r.verdict !== 'over').length,
  };
}

// ---------------------------------------------------------------- restock list

export interface SpeedRow {
  box: Product;
  speed: Speed;
  cost?: CostOnRecord;
  /** Boxes to reorder to cover the next 30 days, when it's running low. */
  reorder: number;
}

/** Every sports box the shop has stocked, fastest seller first. */
export function sportsSpeedBoard(s: LedgerState, at: string): SpeedRow[] {
  return Object.values(s.products)
    .filter((p) => isSportsSealed(p) && !p.contains && p.active)
    .map((box) => {
      const speed = boxSpeed(s, box.id, at);
      const perDay = speed.sold / speed.days;
      const reorder = speed.status === 'low' ? Math.max(1, Math.ceil(perDay * 30) - speed.onHand - speed.incoming) : 0;
      return { box, speed, cost: boxCost(s, box.id), reorder };
    })
    .filter((r) => r.speed.status !== 'none')
    .sort((a, b) => b.speed.perWeek - a.speed.perWeek || a.box.name.localeCompare(b.box.name));
}

export interface PreorderRow {
  title: string;
  date: string;
  productId?: string;
  /** The boxes the shop has sold that are most like this one. */
  history: { name: string; perWeek: number; sold: number; days: number }[];
  /** How the history was matched: same brand and line, or same brand and sport. */
  match?: 'line' | 'brand';
  /** Suggested boxes to preorder: four weeks at the history's rate, less what's on hand or coming. */
  suggest: number;
  why: string;
  onOrder: number;
  stale?: boolean;
  sample: boolean;
}

const YEAR = /\b\d{4}(-\d{2})?\b/g;
const FILLER = /\b(hobby|box(es)?|case|jumbo|blaster|mega|hanger|retail|sample|of|\d+|the|and|fotl|choice)\b/gi;
const BRANDS = ['topps', 'bowman', 'panini', 'upper deck', 'leaf', 'donruss'];
const SPORT_OF = /\b(football|baseball|basketball|hockey|soccer)\b/i;

/** "2026 Bowman Chrome Baseball Hobby Box" -> brand "bowman", line "bowman chrome", sport "baseball". */
export function lineOf(title: string): { brand?: string; line?: string; sport?: string } {
  const t = title.toLowerCase().replace(/\(.*?\)/g, ' ').replace(YEAR, ' ');
  const brand = BRANDS.find((b) => t.includes(b));
  const sport = t.match(SPORT_OF)?.[1];
  if (!brand) return { sport };
  const after = t.slice(t.indexOf(brand) + brand.length).replace(FILLER, ' ').replace(SPORT_OF, ' ').trim().split(/\s+/).filter(Boolean);
  // Topps Chrome and Bowman Chrome are lines; Panini lines often skip the brand (Prizm, Select).
  return { brand, line: after[0] ? `${brand} ${after[0]}` : undefined, sport };
}

/** Upcoming sports releases from the drop calendar, each with how the shop's closest boxes sold and what to preorder. */
export function sportsPreorders(s: LedgerState, releases: Release[], at: string): PreorderRow[] {
  const board = sportsSpeedBoard(s, at);
  const readAt = new Map(releases.map((r) => [r.title.replace(/\s*\(sample\)$/, ''), r]));
  return dropCalendar(s, releases, at)
    .filter((e) => e.kind !== 'incoming' && e.kind !== 'restock_elsewhere' && isSportsTitle(e.title))
    .map((e): PreorderRow => {
      const want = lineOf(e.title);
      const others = board.filter((r) => r.box.id !== e.productId);
      let match: PreorderRow['match'];
      let hist = want.line ? others.filter((r) => lineOf(r.box.name).line === want.line) : [];
      if (hist.length) match = 'line';
      else if (want.brand) {
        hist = others.filter((r) => {
          const l = lineOf(r.box.name);
          return l.brand === want.brand && (!want.sport || l.sport === want.sport);
        });
        if (hist.length) match = 'brand';
      }
      const history = hist.map((r) => ({ name: r.box.name, perWeek: r.speed.perWeek, sold: r.speed.sold, days: r.speed.days }));
      const own = e.productId ? boxSpeed(s, e.productId, at) : undefined;
      const onOrder = own?.incoming ?? 0;
      const onHand = own?.onHand ?? 0;
      const rate = history.length ? history.reduce((n, h) => n + h.perWeek, 0) / history.length : 0;
      const suggest = history.length ? Math.max(0, Math.ceil(rate * 4) - onHand - onOrder) : 0;
      const src = readAt.get(e.title);
      const sample = (src?.title ?? '').endsWith('(sample)');
      let why: string;
      if (!history.length) why = 'No sales history for anything like it yet. Start with a small order and watch the first week.';
      else if (rate === 0) why = `${match === 'line' ? 'The same line' : 'Similar boxes'} has sold none here yet. Start small.`;
      else why = `${match === 'line' ? 'The same line' : 'Other boxes from this brand'} sold about ${Math.round(rate * 10) / 10} a week here. ${suggest ? `${suggest} covers about four weeks${onOrder ? ` on top of ${onOrder} on order` : ''}.` : `What's on hand and on order already covers four weeks.`}`;
      return { title: e.title, date: e.date, productId: e.productId, history, match, suggest, why, onOrder, stale: e.stale, sample };
    })
    .sort((a, b) => b.suggest - a.suggest || a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------- buy offer for walk-ins

export interface SealedRates {
  /** Cash offer as a share of what a box should sell for. */
  cashPct: number;
  creditPct: number;
  /** Taken off both when the shop already has too many. */
  overstockCut: number;
  /** True until the shop sets its own numbers. */
  sample: boolean;
}

export const SAMPLE_SEALED_RATES: SealedRates = { cashPct: 0.6, creditPct: 0.7, overstockCut: 0.1, sample: true };

export interface SealedOffer {
  box: Product;
  boxes: number;
  sellCents?: number;
  sellFrom?: 'shelf' | 'sold';
  sold?: SoldRef;
  cost?: CostOnRecord;
  speed: Speed;
  /** Per box. */
  cashCents?: number;
  creditCents?: number;
  cashTotalCents?: number;
  creditTotalCents?: number;
  notes: string[];
  /** What to look at before paying. */
  checks: string[];
}

export const SEALED_CHECKS = [
  'Wrap is tight with clean factory seams. No glue spots, loose corners or a second layer.',
  'Size and weight match one from your own shelf.',
  'For a case: the case tape and label are intact and the box count is right.',
  'Ask where it came from. Note the seller and any receipt on the buy.',
];

/** A fair offer for sealed boxes someone brings in. Reads only; staff take it in through receiving. */
export function sealedOffer(s: LedgerState, productId: string, units: number, sold: SealedSold[], at: string, rates: SealedRates = SAMPLE_SEALED_RATES): SealedOffer {
  const p = s.products[productId];
  if (!p) throw new Error('That item is not in the catalog');
  const { box, perUnit } = boxOf(s, p);
  const boxes = Math.max(1, Math.round(units)) * perUnit;
  const sref = soldRef(s, box.id, sold, at);
  const cost = boxCost(s, box.id);
  const speed = boxSpeed(s, box.id, at);
  const shelf = box.active && box.shelfPriceCents > 0 ? box.shelfPriceCents : undefined;
  const notes: string[] = [];
  let sellCents: number | undefined;
  let sellFrom: 'shelf' | 'sold' | undefined;
  if (shelf !== undefined && sref) [sellCents, sellFrom] = sref.medianCents < shelf ? [sref.medianCents, 'sold'] : [shelf, 'shelf'];
  else if (shelf !== undefined) [sellCents, sellFrom] = [shelf, 'shelf'];
  else if (sref) [sellCents, sellFrom] = [sref.medianCents, 'sold'];
  if (rates.sample) notes.push('Sample buy rates until the shop sets its own.');
  if (sellCents === undefined) {
    notes.push('No shelf price and no recent sales on file. Look up sold prices before making an offer.');
    return { box, boxes, cost, speed, notes, checks: SEALED_CHECKS };
  }
  if (sellFrom === 'sold') notes.push(`Based on recent sales of ${fmt(sellCents)} a box${shelf !== undefined ? `, under your ${fmt(shelf)} shelf price` : ''}.`);
  else notes.push(`Based on your ${fmt(sellCents)} shelf price${sref ? `, under recent sales of ${fmt(sref.medianCents)}` : ''}.`);
  let cashPct = rates.cashPct;
  let creditPct = rates.creditPct;
  if (speed.status === 'over' || speed.status === 'no_sales') {
    cashPct -= rates.overstockCut;
    creditPct -= rates.overstockCut;
    notes.push(`Lowered ${Math.round(rates.overstockCut * 100)} points: ${speed.note}`);
  }
  let cash = Math.floor((sellCents * cashPct) / 100) * 100;
  const credit = Math.floor((sellCents * creditPct) / 100) * 100;
  if (cost && cash > cost.cents) {
    cash = Math.floor(cost.cents / 100) * 100;
    notes.push(`Cash capped at your distributor cost of ${fmt(cost.cents)} a box: reordering would be cheaper than paying more.`);
  }
  if (!cost) notes.push('No distributor cost on record for this box.');
  return { box, boxes, sellCents, sellFrom, sold: sref, cost, speed, cashCents: cash, creditCents: credit, cashTotalCents: cash * boxes, creditTotalCents: credit * boxes, notes, checks: SEALED_CHECKS };
}
