// Hot list: what to watch this week for singles and slabs, built only from what Depot already holds.
// Moving: cards whose recent sold prices moved against the weeks before (from the comps on file).
// Worth grading: raw near-mint cards in stock where a PSA 10 clears the raw price and the fee by a wide margin.
// Asked for: what customers asked the shop to find, grouped by card, with who to call when one comes in.
// Market-wide movers on cards the shop has never stocked need a paid price feed; see docs/GAPS.md.
import { gradeLabel, gradingUpside, GRADING_FEE_CENTS } from './singles';
import { fits } from './slabBuyers';
import { LedgerState, Product } from './types';
import { stockOf } from './ledger';

const DAY = 86_400_000;
/** Sales this many days old or newer count as recent. */
export const RECENT_DAYS = 14;
/** Sales older than recent and this many days old or newer are the weeks before. */
export const EARLIER_DAYS = 60;
/** A move this large either way makes the list. */
export const MOVE_PCT = 0.1;
/** Worth grading when a PSA 10 would clear raw plus the fee by at least this much. */
export const GRADE_MIN_CENTS = 7500;

export interface Moving {
  productId: string;
  name: string;
  grade: string;
  recentCents: number;
  earlierCents: number;
  pct: number;
  sales: number;
  inStock: number;
  /** Customers have asked for this card. */
  asked: number;
  source: string;
}

export interface GradeTarget {
  productId: string;
  name: string;
  rawCents: number;
  psa10Cents: number;
  feeCents: number;
  upsideCents: number;
  inStock: number;
  asked: number;
}

export interface Ask {
  /** Lower-case card name the asks are grouped by. */
  key: string;
  card: string;
  people: number;
  /** The most anyone said they'd pay, when someone said. */
  maxCents?: number;
  /** Items in stock right now that would fill an ask. */
  inStock: string[];
  since: string;
}

export interface HotList {
  rising: Moving[];
  falling: Moving[];
  grading: GradeTarget[];
  asks: Ask[];
  /** Where the prices came from, once each. */
  sources: string[];
}

const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
};

const cardName = (p: Product) => p.card?.name ?? p.name;
const keyOf = (name: string) => name.trim().toLowerCase();
const onHand = (s: LedgerState, id: string) => {
  const st = stockOf(s, id);
  return st.available + st.reserved + st.held;
};

/** The grade of sale that speaks for this item: raw sales for a raw card, its own grade for a slab. */
function gradeFor(p: Product): string | undefined {
  if (p.kind === 'raw') return 'Raw';
  if (p.kind === 'graded') return gradeLabel(p.card) || undefined;
  return undefined;
}

function askCounts(s: LedgerState): Map<string, Ask> {
  const out = new Map<string, Ask>();
  const add = (card: string, at: string, maxCents?: number) => {
    const key = keyOf(card);
    if (!key) return;
    const a = out.get(key) ?? { key, card: card.trim(), people: 0, inStock: [], since: at };
    a.people += 1;
    if (maxCents && (!a.maxCents || maxCents > a.maxCents)) a.maxCents = maxCents;
    if (at < a.since) a.since = at;
    out.set(key, a);
  };
  for (const w of Object.values(s.slabBuyers?.wants ?? {})) {
    if (!w.active) continue;
    add(w.card, w.at, w.maxCents);
  }
  for (const w of s.wants ?? []) {
    if (w.notifiedAt) continue;
    const p = w.productId ? s.products[w.productId] : undefined;
    if (p && p.kind === 'sealed') continue;
    const name = p ? cardName(p) : w.text;
    if (name) add(name, w.at);
  }
  return out;
}

/** How many open asks mention this item's card. */
function askedFor(asks: Map<string, Ask>, p: Product): number {
  const name = keyOf(cardName(p));
  let n = 0;
  for (const a of asks.values()) if (name.includes(a.key) || a.key.includes(name)) n += a.people;
  return n;
}

export function hotList(s: LedgerState, at = new Date().toISOString(), limit = 5): HotList {
  const now = Date.parse(at);
  const asks = askCounts(s);
  const sources = new Set<string>();
  const moving: Moving[] = [];
  const grading: GradeTarget[] = [];

  for (const p of Object.values(s.products)) {
    if (!p.active || p.kind === 'sealed') continue;
    const c = s.comps?.[p.id];
    const grade = gradeFor(p);
    if (c && grade) {
      const recent: number[] = [];
      const earlier: number[] = [];
      for (const sale of c.sales) {
        if (!sale.grade.startsWith(grade)) continue;
        const age = (now - Date.parse(sale.at)) / DAY;
        if (age < 0) continue;
        if (age <= RECENT_DAYS) recent.push(sale.priceCents);
        else if (age <= EARLIER_DAYS) earlier.push(sale.priceCents);
      }
      if (recent.length >= 2 && earlier.length >= 2) {
        const r = median(recent);
        const e = median(earlier);
        const pct = (r - e) / e;
        if (Math.abs(pct) >= MOVE_PCT) {
          moving.push({
            productId: p.id,
            name: cardName(p),
            grade: grade === 'Raw' ? 'Raw' : grade,
            recentCents: r,
            earlierCents: e,
            pct,
            sales: recent.length + earlier.length,
            inStock: onHand(s, p.id),
            asked: askedFor(asks, p),
            source: c.source,
          });
          sources.add(c.source);
        }
      }
    }
    const up = gradingUpside(s, p.id);
    const held = onHand(s, p.id);
    if (up !== undefined && up >= GRADE_MIN_CENTS && held > 0 && c?.rawCents && c.psa10Cents) {
      grading.push({ productId: p.id, name: cardName(p), rawCents: c.rawCents, psa10Cents: c.psa10Cents, feeCents: GRADING_FEE_CENTS, upsideCents: up, inStock: held, asked: askedFor(asks, p) });
      sources.add(c.source);
    }
  }

  // Fill each ask with what's in stock now.
  for (const a of asks.values()) {
    for (const p of Object.values(s.products)) {
      if (!p.active || p.kind === 'sealed' || onHand(s, p.id) === 0) continue;
      if (!keyOf(cardName(p)).includes(a.key)) continue;
      const slabWants = Object.values(s.slabBuyers?.wants ?? {}).filter((w) => w.active && keyOf(w.card) === a.key);
      if (slabWants.length && !slabWants.some((w) => fits(p, w))) continue;
      a.inStock.push(p.id);
    }
  }

  const byMove = (a: Moving, b: Moving) => Math.abs(b.pct) - Math.abs(a.pct) || b.asked - a.asked;
  return {
    rising: moving
      .filter((m) => m.pct > 0)
      .sort(byMove)
      .slice(0, limit),
    falling: moving
      .filter((m) => m.pct < 0)
      .sort(byMove)
      .slice(0, limit),
    grading: grading.sort((a, b) => b.asked - a.asked || b.upsideCents - a.upsideCents).slice(0, limit),
    asks: [...asks.values()].sort((a, b) => b.people - a.people || a.since.localeCompare(b.since)).slice(0, limit),
    sources: [...sources],
  };
}
