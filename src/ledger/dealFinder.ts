// Deal finder: listings someone else is selling, held up against the shop's own market prices.
// It reads only. Listings are passed in (sample ones for now); nothing is fetched, bid on or bought here.
// A listing gets a market price only from the shop's saved comps for the same card at the same grade.
import { fmt, stockOf } from './ledger';
import { fits } from './slabBuyers';
import type { Grader, LedgerState, Product, SlabWant } from './types';

export const DEAL_STALE_HOURS = 24;

export interface Listing {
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
  card: { name: string; set?: string; number?: string; grader?: Grader; grade?: string };
  seller?: { feedback?: number; pct?: number };
}

export type Verdict = 'deal' | 'fair' | 'over' | 'unknown';

export interface DealRow {
  listing: Listing;
  landedCents: number;
  /** The shop's own market price for this card at this grade, when it has one. */
  marketCents?: number;
  marketFrom?: string;
  /** Market minus landed cost, as a share of market. */
  gapPct?: number;
  verdict: Verdict;
  why: string;
  /** Customers on the slab list this listing would suit. */
  buyers: { customerId: string; name: string; maxCents?: number }[];
  /** What the shop already has of the same card. */
  onHand: number;
  stale: boolean;
  flags: string[];
}

const words = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((x) => x.length > 1);

/** Products for the same card: every word of the listing's card name, and the number when both have one. */
export function sameCard(s: LedgerState, l: Listing): Product[] {
  const need = words(l.card.name);
  const num = l.card.number?.split('/')[0].replace(/^0+/, '');
  return Object.values(s.products).filter((p) => {
    if (!p.card) return false;
    const have = new Set([...words(p.card.name), ...words(p.name)]);
    if (!need.every((w) => have.has(w))) return false;
    const pn = p.card.number?.split('/')[0].replace(/^0+/, '');
    if (num && pn && num !== pn) return false;
    if (l.card.set && p.card.set && !words(l.card.set).every((w) => words(`${p.card!.set} ${p.name}`).includes(w))) return false;
    return true;
  });
}

function marketForListing(s: LedgerState, l: Listing): { cents?: number; from?: string } {
  for (const p of sameCard(s, l)) {
    const c = s.comps?.[p.id];
    if (!c || !c.source) continue;
    const cents = !l.card.grader ? c.rawCents : l.card.grade === '10' ? c.psa10Cents : l.card.grade === '9' ? c.psa9Cents : undefined;
    // Only PSA comps are on file, so a BGS or CGC slab gets no number rather than a guess.
    if (l.card.grader && l.card.grader !== 'PSA') return {};
    if (cents) return { cents, from: c.source };
  }
  return {};
}

/** Score each listing. dealPct is how far under market counts as a deal (0.2 = 20% under). */
export function findDeals(s: LedgerState, listings: Listing[], at = new Date().toISOString(), dealPct = 0.2): DealRow[] {
  const wants = Object.values(s.slabBuyers?.wants ?? {}).filter((w) => w.active);
  return listings
    .map((l): DealRow => {
      const landed = l.priceCents + l.shippingCents;
      const m = marketForListing(s, l);
      const stale = (Date.parse(at) - Date.parse(l.fetchedAt)) / 3_600_000 > DEAL_STALE_HOURS;
      const ended = !!l.endsAt && l.endsAt <= at;
      const flags: string[] = [];
      if (l.source === 'sample') flags.push('Sample listing');
      if (l.kind === 'auction') flags.push('Auction: the price can still go up');
      if (stale) flags.push(`Read more than ${DEAL_STALE_HOURS} hours ago`);
      if (ended) flags.push('Listing has ended');
      if (l.seller?.pct !== undefined && l.seller.pct < 98) flags.push(`Seller feedback ${l.seller.pct}%`);
      if (l.seller?.feedback !== undefined && l.seller.feedback < 50) flags.push('New seller');
      const buyers = l.card.grader
        ? wants
            .filter((w) => slabFits(l, landed, w))
            .map((w) => ({ customerId: w.customerId, name: s.customers[w.customerId]?.name ?? 'Customer', maxCents: w.maxCents }))
        : [];
      const onHand = sameCard(s, l)
        .filter((p) => (l.card.grader ? p.card?.grader === l.card.grader && p.card?.grade === l.card.grade : !p.card?.grader))
        .reduce((n, p) => n + stockOf(s, p.id).available, 0);
      if (!m.cents) return { listing: l, landedCents: landed, verdict: 'unknown', why: 'No market price on file for this card at this grade. Look it up before deciding.', buyers, onHand, stale, flags };
      const gap = (m.cents - landed) / m.cents;
      const verdict: Verdict = ended ? 'unknown' : gap >= dealPct ? 'deal' : gap >= 0 ? 'fair' : 'over';
      const why =
        verdict === 'deal'
          ? `${fmt(m.cents - landed)} under the shop's market price, shipping included.`
          : verdict === 'fair'
            ? `Close to market: ${fmt(m.cents - landed)} under, shipping included.`
            : verdict === 'over'
              ? `${fmt(landed - m.cents)} over the shop's market price.`
              : 'Listing has ended.';
      return { listing: l, landedCents: landed, marketCents: m.cents, marketFrom: m.from, gapPct: gap, verdict, why, buyers, onHand, stale, flags };
    })
    .sort((a, b) => rank(a) - rank(b) || (b.gapPct ?? -9) - (a.gapPct ?? -9));
}

const rank = (r: DealRow) => (r.verdict === 'deal' ? 0 : r.verdict === 'fair' ? 1 : r.verdict === 'unknown' ? 2 : 3) - (r.buyers.length ? 0.5 : 0) + (r.stale ? 0.8 : 0);

function slabFits(l: Listing, landed: number, w: SlabWant): boolean {
  const fake = { kind: 'graded', name: l.title, shelfPriceCents: landed, card: { name: l.card.name, set: l.card.set ?? '', number: l.card.number ?? '', grader: l.card.grader, grade: l.card.grade, game: '' } } as unknown as Product;
  return fits(fake, w);
}

export function dealSummary(rows: DealRow[]) {
  return {
    deals: rows.filter((r) => r.verdict === 'deal').length,
    forBuyers: rows.filter((r) => r.buyers.length > 0 && r.verdict !== 'over').length,
    unknown: rows.filter((r) => r.verdict === 'unknown').length,
  };
}
